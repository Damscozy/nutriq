package health

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/nutriq/backend/internal/database/db"
)

func (r *Recorder) sum(kind, name string) (m minute) {
	for k, v := range r.minutes {
		if k.kind == kind && k.name == name {
			m.add(*v)
		}
	}
	return m
}

func TestProviderCalls(t *testing.T) {
	status := 200
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) }))
	r := New()
	c := r.Client(Prices, &http.Client{Timeout: time.Second})
	get := func(ctx context.Context) {
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+"/secret-path", nil)
		if res, err := c.Do(req); err == nil {
			_ = res.Body.Close()
		}
	}
	for _, status = range []int{200, 404, 401, 429, 503} {
		get(context.Background())
	}
	gone, cancel := context.WithCancel(context.Background())
	cancel()
	get(gone) // the caller left: nobody's failure
	srv.Close()
	get(context.Background())

	m := r.sum(Provider, Prices)
	if m.calls != 6 || m.refused != 1 || m.failures != 4 || m.lastOK == nil || m.lastFailure == nil {
		t.Fatalf("counts: %+v", m)
	}
	var reasons []string
	for _, f := range r.failures {
		reasons = append(reasons, f.Reason)
	}
	if len(reasons) != 4 || reasons[0] != "status_401" || reasons[3] != "no_connection" {
		t.Fatalf("reasons: %v", reasons)
	}
}

func TestDatabaseErrors(t *testing.T) {
	r := New()
	for _, err := range []error{nil, pgx.ErrNoRows, context.Canceled, &pgconn.PgError{Code: "23505"}, &pgconn.PgError{Code: "22P02"}, &pgconn.PgError{Code: "57014"}} {
		r.TraceQueryEnd(context.Background(), nil, pgx.TraceQueryEndData{Err: err})
	}
	if len(r.failures) != 0 {
		t.Fatalf("not failures: %+v", r.failures)
	}
	r.TraceQueryEnd(context.Background(), nil, pgx.TraceQueryEndData{Err: &pgconn.PgError{Code: "53300"}})
	r.TraceConnectEnd(context.Background(), pgx.TraceConnectEndData{Err: context.DeadlineExceeded})
	if len(r.failures) != 2 || r.failures[0].Reason != "sql_53300" || r.failures[1].Reason != "timeout" {
		t.Fatalf("failures: %+v", r.failures)
	}
}

type brokenTx struct{}

func (brokenTx) InTx(context.Context, func(*db.Queries) error) error {
	return errors.New("database away")
}

func TestFlushKeepsWhatItCouldNotWrite(t *testing.T) {
	r := New()
	r.record(Endpoint, "GET /a", time.Second, failed, "INTERNAL", "")
	if r.Flush(context.Background(), brokenTx{}) == nil {
		t.Fatal("no error")
	}
	r.record(Endpoint, "GET /a", time.Second, ok, "", "")
	if m := r.sum(Endpoint, "GET /a"); m.calls != 2 || m.failures != 1 || m.totalMS != 2000 || len(r.failures) != 1 {
		t.Fatalf("lost: %+v %v", m, r.failures)
	}
	var none *Recorder
	none.record(Endpoint, "GET /a", 0, ok, "", "")
	if none.Client(Google, &http.Client{}).Transport != nil || none.Flush(context.Background(), brokenTx{}) != nil {
		t.Fatal("a nil recorder does nothing")
	}
}

func TestState(t *testing.T) {
	a := time.Now()
	b := a.Add(time.Second)
	for want, i := range map[string]Item{
		NoCalls: {}, Working: {Calls: 1, LastOKAt: &a}, Failing: {Calls: 2, Failures: 1, LastOKAt: &a, LastFailureAt: &b},
		Unsteady: {Calls: 2, Failures: 1, LastOKAt: &b, LastFailureAt: &a},
	} {
		if got := state(i); got != want {
			t.Errorf("%+v is %s, want %s", i, got, want)
		}
	}
}
