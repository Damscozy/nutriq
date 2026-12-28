package productanalytics

import (
	"context"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

// MinGroupSize hides any breakdown group smaller than this, so small countries cannot single out a user.
const MinGroupSize = 5

// Range is an inclusive range of UTC days.
type Range struct {
	From time.Time
	To   time.Time
}

// ParseRange reads from/to (YYYY-MM-DD, UTC). Defaults to the last 30 days; at most 366 days.
func ParseRange(from, to string, now time.Time) (Range, error) {
	end := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	r := Range{From: end.AddDate(0, 0, -29), To: end}
	v := httpx.NewValidator()
	if to != "" {
		t, ok := httpx.ParseDate(to)
		v.Check(ok, "to", "must be a date (YYYY-MM-DD)")
		r.To = t
	}
	if from != "" {
		f, ok := httpx.ParseDate(from)
		v.Check(ok, "from", "must be a date (YYYY-MM-DD)")
		r.From = f
	}
	v.Check(!r.From.After(r.To), "from", "must not be after to")
	v.Check(r.To.Sub(r.From) <= 366*24*time.Hour, "from", "range is limited to 366 days")
	return r, v.Err()
}

func (r Range) endExclusive() time.Time { return r.To.AddDate(0, 0, 1) }

type DayValue struct {
	Day   string `json:"day"`
	Value int64  `json:"value"`
}

type CountryValue struct {
	CountryCode string `json:"country_code"`
	// Users is null when the group is smaller than MinGroupSize.
	Users      *int64 `json:"users"`
	Suppressed bool   `json:"suppressed"`
}

type Overview struct {
	From             string         `json:"from"`
	To               string         `json:"to"`
	DAU              []DayValue     `json:"dau"`
	WAU              int64          `json:"wau"`
	MAU              int64          `json:"mau"`
	ActiveInRange    int64          `json:"active_in_range"`
	Signups          int64          `json:"signups"`
	PaidStarts       int64          `json:"paid_starts"`
	Churned          int64          `json:"churned"`
	PaidSubscribers  int64          `json:"paid_subscribers"`
	ActiveByCountry  []CountryValue `json:"active_by_country"`
	PaidMovementDays []Movement     `json:"paid_movement"`
}

type Movement struct {
	Day        string `json:"day"`
	PaidStarts int64  `json:"paid_starts"`
	Churned    int64  `json:"churned"`
}

func day(t time.Time) string { return t.UTC().Format("2006-01-02") }

// Overview: DAU series, WAU and MAU ending on `to`, signups, paid starts and churn (from the subscription audit
// trail), current paid subscribers, and active users by country with small groups suppressed.
func (s Service) Overview(ctx context.Context, r Range) (Overview, error) {
	return reuse(ctx, s.Reports, "overview", r, func(ctx context.Context) (Overview, error) { return s.overview(ctx, r) })
}

func (s Service) overview(ctx context.Context, r Range) (Overview, error) {
	out := Overview{From: day(r.From), To: day(r.To), DAU: []DayValue{}, ActiveByCountry: []CountryValue{}, PaidMovementDays: []Movement{}}
	series, err := s.Q.DailyActiveSeries(ctx, db.DailyActiveSeriesParams{FromDay: r.From, ToDay: r.To})
	if err != nil {
		return out, err
	}
	byDay := map[string]int64{}
	for _, d := range series {
		byDay[day(d.Day)] = d.Users
	}
	for d := r.From; !d.After(r.To); d = d.AddDate(0, 0, 1) {
		out.DAU = append(out.DAU, DayValue{Day: day(d), Value: byDay[day(d)]})
	}
	if out.WAU, err = s.Q.DistinctActiveBetween(ctx, db.DistinctActiveBetweenParams{FromDay: r.To.AddDate(0, 0, -6), ToDay: r.To}); err != nil {
		return out, err
	}
	if out.MAU, err = s.Q.DistinctActiveBetween(ctx, db.DistinctActiveBetweenParams{FromDay: r.To.AddDate(0, 0, -29), ToDay: r.To}); err != nil {
		return out, err
	}
	if out.ActiveInRange, err = s.Q.DistinctActiveBetween(ctx, db.DistinctActiveBetweenParams{FromDay: r.From, ToDay: r.To}); err != nil {
		return out, err
	}
	if out.Signups, err = s.Q.SignupsBetween(ctx, db.SignupsBetweenParams{FromTs: r.From, ToTs: r.endExclusive()}); err != nil {
		return out, err
	}
	mv, err := s.Q.SubscriptionMovement(ctx, db.SubscriptionMovementParams{FromTs: r.From, ToTs: r.endExclusive()})
	if err != nil {
		return out, err
	}
	for _, m := range mv {
		out.PaidStarts += m.PaidStarts
		out.Churned += m.Churned
		out.PaidMovementDays = append(out.PaidMovementDays, Movement{Day: day(m.Day), PaidStarts: m.PaidStarts, Churned: m.Churned})
	}
	if out.PaidSubscribers, err = s.Q.PaidSubscribersNow(ctx); err != nil {
		return out, err
	}
	countries, err := s.Q.ActiveByCountry(ctx, db.ActiveByCountryParams{FromDay: r.From, ToDay: r.To})
	if err != nil {
		return out, err
	}
	for _, c := range countries {
		cv := CountryValue{CountryCode: c.CountryCode}
		if c.Users < MinGroupSize {
			cv.Suppressed = true
		} else {
			n := c.Users
			cv.Users = &n
		}
		out.ActiveByCountry = append(out.ActiveByCountry, cv)
	}
	return out, nil
}

type EventCount struct {
	Event  string `json:"event"`
	Events int64  `json:"events"`
	Users  int64  `json:"users"`
}

func (s Service) EventCounts(ctx context.Context, r Range) ([]EventCount, error) {
	rows, err := reuse(ctx, s.Reports, "events", r, func(ctx context.Context) ([]db.EventCountsRow, error) {
		return s.Q.EventCounts(ctx, db.EventCountsParams{FromTs: r.From, ToTs: r.endExclusive()})
	})
	out := make([]EventCount, 0, len(rows))
	for _, x := range rows {
		out = append(out, EventCount{Event: x.EventName, Events: x.Events, Users: x.Users})
	}
	return out, err
}

type FunnelStep struct {
	Event string `json:"event"`
	Users int    `json:"users"`
	// Conversion from the previous step (1 for the first step); null when the previous step had no users.
	StepConversion *float64 `json:"step_conversion"`
}

type Funnel struct {
	Steps        []FunnelStep `json:"steps"`
	WindowHours  int          `json:"window_hours"`
	OverallRatio *float64     `json:"overall_conversion"`
}

// Funnel counts subjects who did step 1 in the range, then each later step in order within windowHours of step 1.
func (s Service) Funnel(ctx context.Context, r Range, rawSteps string, windowHours int) (Funnel, error) {
	steps := cleanSteps(rawSteps)
	v := httpx.NewValidator()
	v.Check(len(steps) >= 2 && len(steps) <= 8, "steps", "must list 2 to 8 events")
	for _, st := range steps {
		v.Check(slices.Contains(Events, st), "steps", "must be known event names")
	}
	if windowHours == 0 {
		windowHours = 7 * 24
	}
	v.Check(windowHours >= 1 && windowHours <= 90*24, "window_hours", "must be between 1 and 2160")
	if err := v.Err(); err != nil {
		return Funnel{}, err
	}
	return reuse(ctx, s.Reports, "funnel", []any{r, steps, windowHours}, func(ctx context.Context) (Funnel, error) {
		return s.funnel(ctx, r, steps, windowHours)
	})
}

func (s Service) funnel(ctx context.Context, r Range, steps []string, windowHours int) (Funnel, error) {
	window := time.Duration(windowHours) * time.Hour
	out := Funnel{Steps: []FunnelStep{}, WindowHours: windowHours}
	firsts, err := s.Q.FirstOccurrences(ctx, db.FirstOccurrencesParams{EventName: steps[0], FromTs: r.From, ToTs: r.endExclusive()})
	if err != nil {
		return out, err
	}
	start := map[uuid.UUID]time.Time{}
	last := map[uuid.UUID]time.Time{}
	for _, f := range firsts {
		start[f.SubjectID], last[f.SubjectID] = f.FirstAt, f.FirstAt
	}
	out.Steps = append(out.Steps, FunnelStep{Event: steps[0], Users: len(last), StepConversion: ptr(1.0)})
	for _, st := range steps[1:] {
		ids := make([]uuid.UUID, 0, len(last))
		for id := range last {
			ids = append(ids, id)
		}
		next := map[uuid.UUID]time.Time{}
		if len(ids) > 0 {
			rows, err := s.Q.EventTimesForSubjects(ctx, db.EventTimesForSubjectsParams{EventName: st, FromTs: r.From,
				ToTs: r.endExclusive().Add(window), SubjectIds: ids})
			if err != nil {
				return out, err
			}
			for _, row := range rows {
				if _, done := next[row.SubjectID]; done {
					continue
				}
				prev := last[row.SubjectID]
				if !row.OccurredAt.Before(prev) && row.OccurredAt.Sub(start[row.SubjectID]) <= window {
					next[row.SubjectID] = row.OccurredAt
				}
			}
		}
		step := FunnelStep{Event: st, Users: len(next)}
		if len(last) > 0 {
			step.StepConversion = ptr(float64(len(next)) / float64(len(last)))
		}
		out.Steps = append(out.Steps, step)
		last = next
	}
	if out.Steps[0].Users > 0 {
		out.OverallRatio = ptr(float64(out.Steps[len(out.Steps)-1].Users) / float64(out.Steps[0].Users))
	}
	return out, nil
}

func ptr[T any](v T) *T { return &v }

type Cohort struct {
	CohortWeek string `json:"cohort_week"`
	Size       int64  `json:"size"`
	// Retained[n] = users active in week n after the cohort week (Retained[0] = Size).
	Retained []int64 `json:"retained"`
}

// Retention returns weekly cohorts (by first active week) for the last `weeks` weeks.
func (s Service) Retention(ctx context.Context, weeks int) ([]Cohort, error) {
	if weeks == 0 {
		weeks = 8
	}
	if weeks < 1 || weeks > 52 {
		return nil, httpx.Validation(map[string]string{"weeks": "must be between 1 and 52"})
	}
	now := s.now().UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	monday := today.AddDate(0, 0, -((int(today.Weekday()) + 6) % 7))
	from := monday.AddDate(0, 0, -7*(weeks-1))
	rows, err := reuse(ctx, s.Reports, "retention", from, func(ctx context.Context) ([]db.CohortRetentionRow, error) {
		return s.Q.CohortRetention(ctx, from)
	})
	if err != nil {
		return nil, err
	}
	out := []Cohort{}
	idx := map[string]int{}
	for _, r := range rows {
		k := day(r.CohortWeek)
		i, ok := idx[k]
		if !ok {
			span := int(monday.Sub(r.CohortWeek).Hours()/(24*7)) + 1
			out = append(out, Cohort{CohortWeek: k, Retained: make([]int64, span)})
			i = len(out) - 1
			idx[k] = i
		}
		if int(r.WeekOffset) < len(out[i].Retained) && r.WeekOffset >= 0 {
			out[i].Retained[r.WeekOffset] = r.Users
		}
		if r.WeekOffset == 0 {
			out[i].Size = r.Users
		}
	}
	return out, nil
}
