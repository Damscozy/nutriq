// Package health records how the API's endpoints and the outside services it calls are doing, for the admin dashboard.
// It keeps counts per minute, by route pattern or service name, and a short line for each failure. It never sees a
// user, a real address, a query or a body.
package health

import (
	"context"
	"crypto/tls"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/notifications/mailer"
)

// Kinds of thing that can fail.
const (
	Endpoint = "endpoint"
	Provider = "provider"
)

// The outside services.
const (
	Database  = "database"
	Email     = "email"
	Push      = "push"
	Purchases = "revenuecat_purchases"
	Prices    = "revenuecat_prices"
	Google    = "google"
	OpenAI    = "openai"
	Redis     = "redis"
)

const (
	flushEvery = 5 * time.Second
	// While the database is away the counts wait in memory, up to these limits.
	maxMinutes  = 5000
	maxFailures = 200
	// Retention is how long counts and failures are kept.
	Retention = 30 * 24 * time.Hour
)

type key struct {
	kind, name string
	minute     time.Time
}

type minute struct {
	calls, failures, refused int32
	totalMS                  int64
	maxMS                    int32
	lastOK, lastFailure      *time.Time
}

func (m *minute) add(o minute) {
	m.calls += o.calls
	m.failures += o.failures
	m.refused += o.refused
	m.totalMS += o.totalMS
	m.maxMS = max(m.maxMS, o.maxMS)
	m.lastOK, m.lastFailure = later(m.lastOK, o.lastOK), later(m.lastFailure, o.lastFailure)
}

func later(a, b *time.Time) *time.Time {
	if a == nil || (b != nil && b.After(*a)) {
		return b
	}
	return a
}

// Recorder collects outcomes in memory and writes them to the database every few seconds. A nil Recorder records nothing.
type Recorder struct {
	mu       sync.Mutex
	writing  sync.Mutex
	minutes  map[key]*minute
	failures []db.AddHealthFailuresParams
}

func New() *Recorder { return &Recorder{minutes: map[key]*minute{}} }

type outcome int

const (
	ok outcome = iota
	refused
	failed
)

func (r *Recorder) record(kind, name string, took time.Duration, o outcome, reason, requestID string) {
	if r == nil {
		return
	}
	now := time.Now().UTC()
	ms := took.Milliseconds()
	m := minute{calls: 1, totalMS: ms, maxMS: int32(min(ms, 1<<30))} //nolint:gosec // bounded
	if o == failed {
		m.failures, m.lastFailure = 1, &now
	} else {
		m.lastOK = &now
		if o == refused {
			m.refused = 1
		}
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.merge(key{kind, name, now.Truncate(time.Minute)}, m)
	if o == failed && len(r.failures) < maxFailures {
		f := db.AddHealthFailuresParams{Kind: kind, Name: name, Reason: reason, At: now}
		if requestID != "" {
			f.RequestID = &requestID
		}
		r.failures = append(r.failures, f)
	}
}

// merge needs r.mu.
func (r *Recorder) merge(k key, m minute) {
	have, found := r.minutes[k]
	if !found {
		if len(r.minutes) >= maxMinutes {
			return
		}
		have = &minute{}
		r.minutes[k] = have
	}
	have.add(m)
}

// quiet routes are called by machines all day, or by the health page itself.
var quiet = map[string]bool{"/health": true, "/healthz": true, "/ready": true, "/readyz": true, "/api/v1/admin/health": true}

// Observe records one answered request (see middleware.AccessLog). A server error is a failure. A 4xx answer means the
// server did its job and turned the request down.
func (r *Recorder) Observe(req *http.Request, route string, status int, code string, took time.Duration) {
	// No route: a wrong address or method, usually a bot. A cancelled request: the person left.
	if route == "" || quiet[route] || status == http.StatusMethodNotAllowed || code == httpx.CodeNotFound && route[len(route)-1] == '*' ||
		errors.Is(req.Context().Err(), context.Canceled) {
		return
	}
	o, reason := ok, ""
	switch {
	case code == httpx.CodeNotConfigured || code == httpx.CodeAINotConfigured:
		o = refused // switched off on purpose, not broken
	case status >= 500:
		o, reason = failed, "status_"+strconv.Itoa(status)
		if code != "" {
			reason = code
		}
	case status >= 400:
		o = refused
	}
	r.record(Endpoint, req.Method+" "+route, took, o, reason, httpx.RequestID(req.Context()))
}

type transport struct {
	name string
	rec  *Recorder
	next http.RoundTripper
}

// Client records every call that c makes as the given provider's, and returns c.
func (r *Recorder) Client(name string, c *http.Client) *http.Client {
	if r != nil {
		next := c.Transport
		if next == nil {
			next = http.DefaultTransport
		}
		c.Transport = transport{name: name, rec: r, next: next}
	}
	return c
}

func (t transport) RoundTrip(req *http.Request) (*http.Response, error) {
	start := time.Now()
	res, err := t.next.RoundTrip(req)
	if errors.Is(err, context.Canceled) {
		return res, err
	}
	o, reason := ok, ""
	if err != nil {
		o, reason = failed, Reason(err)
	} else if s := res.StatusCode; s >= 400 {
		o, reason = refused, "status_"+strconv.Itoa(s)
		// A wrong key, an unpaid bill, a limit or a broken service. Any other 4xx is an answer about one request.
		switch s {
		case http.StatusUnauthorized, http.StatusPaymentRequired, http.StatusForbidden, http.StatusRequestTimeout, http.StatusTooManyRequests:
			o = failed
		default:
			if s >= 500 {
				o = failed
			}
		}
	}
	t.rec.record(Provider, t.name, time.Since(start), o, reason, httpx.RequestID(req.Context()))
	return res, err
}

// Reason names a connection problem without repeating the error's text, which can hold addresses.
func Reason(err error) string {
	var ne net.Error
	var dns *net.DNSError
	var cert *tls.CertificateVerificationError
	switch {
	case errors.Is(err, context.DeadlineExceeded) || errors.As(err, &ne) && ne.Timeout():
		return "timeout"
	case errors.As(err, &dns):
		return "address_not_found"
	case errors.As(err, &cert):
		return "bad_certificate"
	default:
		return "no_connection"
	}
}

type recordedMailer struct {
	rec  *Recorder
	next mailer.Mailer
}

// Mailer records every email that m sends as the email provider's work, for senders that are not HTTP clients.
func (r *Recorder) Mailer(m mailer.Mailer) mailer.Mailer { return recordedMailer{r, m} }

func (m recordedMailer) Send(ctx context.Context, msg mailer.Message) error {
	start := time.Now()
	err := m.next.Send(ctx, msg)
	o, reason := ok, ""
	if err != nil {
		o, reason = failed, "not_sent"
	}
	m.rec.record(Provider, Email, time.Since(start), o, reason, httpx.RequestID(ctx))
	return err
}

// The database tracer (pgx.QueryTracer) records only failures: a working database is asked directly by the report.

type started struct{}

func (r *Recorder) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	return context.WithValue(ctx, started{}, time.Now())
}

func (r *Recorder) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryEndData) {
	r.database(ctx, d.Err)
}

func (r *Recorder) TraceConnectStart(ctx context.Context, _ pgx.TraceConnectStartData) context.Context {
	return context.WithValue(ctx, started{}, time.Now())
}

func (r *Recorder) TraceConnectEnd(ctx context.Context, d pgx.TraceConnectEndData) {
	r.database(ctx, d.Err)
}

func (r *Recorder) database(ctx context.Context, err error) {
	if err == nil || errors.Is(err, context.Canceled) || errors.Is(err, pgx.ErrNoRows) {
		return
	}
	reason := ""
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		// Broken rules (23) and bad values (22) are answers about one request, and a request that was cancelled is 57014.
		if len(pe.Code) < 2 || pe.Code[:2] == "23" || pe.Code[:2] == "22" || pe.Code == "57014" {
			return
		}
		reason = "sql_" + pe.Code
	} else {
		reason = Reason(err)
	}
	at, _ := ctx.Value(started{}).(time.Time)
	if at.IsZero() {
		at = time.Now()
	}
	r.record(Provider, Database, time.Since(at), failed, reason, httpx.RequestID(ctx))
}

// Run writes what was collected every few seconds until ctx ends.
func (r *Recorder) Run(ctx context.Context, tx database.TxRunner) {
	t := time.NewTicker(flushEvery)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if err := r.Flush(ctx, tx); err != nil {
				slog.WarnContext(ctx, "health counts not written yet", "err", err)
			}
		}
	}
}

// Flush writes what was collected. If that fails it is kept for the next time.
func (r *Recorder) Flush(ctx context.Context, tx database.TxRunner) error {
	if r == nil {
		return nil
	}
	r.writing.Lock()
	defer r.writing.Unlock()
	r.mu.Lock()
	minutes, failures := r.minutes, r.failures
	r.minutes, r.failures = map[key]*minute{}, nil
	r.mu.Unlock()
	if len(minutes) == 0 {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	err := tx.InTx(ctx, func(q *db.Queries) error {
		rows := make([]db.AddHealthMinutesParams, 0, len(minutes))
		for k, m := range minutes {
			rows = append(rows, db.AddHealthMinutesParams{Kind: k.kind, Name: k.name, Minute: k.minute, Calls: m.calls,
				Failures: m.failures, Refused: m.refused, TotalMs: m.totalMS, MaxMs: m.maxMS, LastOkAt: m.lastOK, LastFailureAt: m.lastFailure})
		}
		if err := database.All(q.AddHealthMinutes(ctx, rows).Exec); err != nil || len(failures) == 0 {
			return err
		}
		return database.All(q.AddHealthFailures(ctx, failures).Exec)
	})
	if err != nil {
		r.mu.Lock()
		defer r.mu.Unlock()
		for k, m := range minutes {
			r.merge(k, *m)
		}
		r.failures = append(failures, r.failures...)
		r.failures = r.failures[:min(len(r.failures), maxFailures)]
	}
	return err
}
