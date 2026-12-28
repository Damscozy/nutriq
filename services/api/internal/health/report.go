package health

import (
	"context"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/redis/go-redis/v9"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

// States of an endpoint or a provider.
const (
	Failing   = "failing"    // the latest call failed
	Unsteady  = "unsteady"   // some calls failed, but the latest one worked
	Working   = "working"    // no failures
	NoCalls   = "no_calls"   // nothing called it in this period
	NotSetUp  = "not_set_up" // the server has no key for it
	maxPeriod = 7 * 24 * 60  // minutes
)

type Item struct {
	Name          string     `json:"name"`
	State         string     `json:"state"`
	Calls         int64      `json:"calls"`
	Failures      int64      `json:"failures"`
	Refused       int64      `json:"refused"`
	AverageMS     int64      `json:"average_ms"`
	SlowestMS     int32      `json:"slowest_ms"`
	LastOKAt      *time.Time `json:"last_ok_at"`
	LastFailureAt *time.Time `json:"last_failure_at"`
}

type Failure struct {
	Kind      string    `json:"kind"`
	Name      string    `json:"name"`
	Reason    string    `json:"reason"`
	RequestID *string   `json:"request_id"`
	At        time.Time `json:"at"`
}

type Report struct {
	AsOf      time.Time `json:"as_of"`
	Minutes   int       `json:"minutes"`
	Endpoints []Item    `json:"endpoints"`
	Providers []Item    `json:"providers"`
	Failures  []Failure `json:"failures"`
}

type Service struct {
	Q     *db.Queries
	Tx    database.TxRunner
	Rec   *Recorder
	Redis *redis.Client // optional
	// Ping asks the database for an answer.
	Ping func(context.Context) error
	// Providers says which outside services are set up.
	Providers map[string]bool
}

// known reads the epoch, which stands for never, as nothing.
func known(t time.Time) *time.Time {
	if t.Unix() == 0 {
		return nil
	}
	return &t
}

func state(i Item) string {
	switch {
	case i.Failures > 0 && (i.LastOKAt == nil || !i.LastOKAt.After(*i.LastFailureAt)):
		return Failing
	case i.Failures > 0:
		return Unsteady
	case i.Calls > 0:
		return Working
	}
	return NoCalls
}

// rank puts what needs attention first.
var rank = map[string]int{Failing: 0, Unsteady: 1, Working: 2, NoCalls: 3, NotSetUp: 4}

func (s Service) Report(ctx context.Context, minutes int) (Report, error) {
	now := time.Now().UTC()
	out := Report{AsOf: now, Minutes: minutes, Endpoints: []Item{}, Providers: []Item{}, Failures: []Failure{}}
	// What this process saw in the last seconds counts too.
	if err := s.Rec.Flush(ctx, s.Tx); err != nil {
		slog.WarnContext(ctx, "health counts not written yet", "err", err)
	}
	since := now.Add(-time.Duration(minutes) * time.Minute)
	rows, err := s.Q.HealthTotals(ctx, since.Truncate(time.Minute))
	if err != nil {
		return out, err
	}
	providers := map[string]Item{}
	for _, r := range rows {
		i := Item{Name: r.Name, Calls: r.Calls, Failures: r.Failures, Refused: r.Refused, SlowestMS: r.MaxMs, LastOKAt: known(r.LastOkAt), LastFailureAt: known(r.LastFailureAt)}
		if r.Calls > 0 {
			i.AverageMS = r.TotalMs / r.Calls
		}
		i.State = state(i)
		if r.Kind == Provider {
			providers[i.Name] = i
		} else {
			out.Endpoints = append(out.Endpoints, i)
		}
	}
	// These two are asked now. Their recorded failures stay visible beside the answer.
	ask := func(name string, ping func(context.Context) error) {
		c, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		start := time.Now()
		err := ping(c)
		i := providers[name]
		i.Name, i.AverageMS = name, time.Since(start).Milliseconds()
		at := time.Now().UTC()
		if err != nil {
			i.Failures, i.LastFailureAt = i.Failures+1, &at
		} else {
			i.LastOKAt = &at
		}
		i.Calls++
		i.State = state(i)
		providers[name] = i
	}
	if s.Ping != nil {
		ask(Database, s.Ping)
	}
	if s.Redis != nil {
		ask(Redis, func(c context.Context) error { return s.Redis.Ping(c).Err() })
	}
	for name, setUp := range s.Providers {
		i, called := providers[name]
		if !called {
			i = Item{Name: name, State: NoCalls}
		}
		if !setUp {
			i.State = NotSetUp
		}
		providers[name] = i
	}
	for _, i := range providers {
		out.Providers = append(out.Providers, i)
	}
	order := func(a, b Item) int {
		if d := rank[a.State] - rank[b.State]; d != 0 {
			return d
		}
		if d := b.Failures - a.Failures; d != 0 {
			return int(d)
		}
		if d := b.Calls - a.Calls; d != 0 {
			return int(d)
		}
		return strings.Compare(a.Name, b.Name)
	}
	slices.SortFunc(out.Endpoints, order)
	slices.SortFunc(out.Providers, order)
	failures, err := s.Q.RecentHealthFailures(ctx, since)
	for _, f := range failures {
		out.Failures = append(out.Failures, Failure(f))
	}
	return out, err
}

// AdminRoutes must be mounted behind a role check.
func (s Service) AdminRoutes(r chi.Router) {
	r.Get("/admin/health", func(w http.ResponseWriter, r *http.Request) {
		minutes := 60
		if v := r.URL.Query().Get("minutes"); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil || n < 1 || n > maxPeriod {
				httpx.Fail(w, r, httpx.Validation(map[string]string{"minutes": "must be from 1 to " + strconv.Itoa(maxPeriod)}))
				return
			}
			minutes = n
		}
		out, err := s.Report(r.Context(), minutes)
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		httpx.JSON(w, http.StatusOK, out)
	})
}

// Purge deletes what is older than Retention.
func Purge(q *db.Queries) func(context.Context) error {
	return func(ctx context.Context) error {
		_, err := q.DeleteHealthBefore(ctx, time.Now().Add(-Retention))
		return err
	}
}
