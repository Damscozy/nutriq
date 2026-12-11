package productanalytics

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

// TierSource returns the user's effective subscription tier (subscriptions.Gate).
type TierSource interface {
	Tier(ctx context.Context, uid uuid.UUID) (string, error)
}

type Service struct {
	Q     *db.Queries
	Tx    database.TxRunner
	Tiers TierSource
	Now   func() time.Time
}

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

const MaxBatch = 50

type EventInput struct {
	ID         uuid.UUID      `json:"id"`
	Name       string         `json:"name"`
	OccurredAt time.Time      `json:"occurred_at"`
	Properties map[string]any `json:"properties"`
	Platform   string         `json:"platform"`
	AppVersion *string        `json:"app_version"`
}

type Rejected struct {
	Index  int    `json:"index"`
	Reason string `json:"reason"`
}

type IngestResult struct {
	Accepted   int        `json:"accepted"`
	Duplicates int        `json:"duplicates"`
	Rejected   []Rejected `json:"rejected"`
	// OptedOut is true when the user has turned analytics off: nothing was stored.
	OptedOut bool `json:"opted_out"`
}

var platforms = map[string]bool{"ios": true, "android": true, "web": true}

// Ingest validates and stores a batch for the authenticated user. Invalid events are rejected one by one; the
// rest are stored. Country and tier are read from the database. Timestamps more than 7 days old or in the future
// are replaced with the receive time.
func (s Service) Ingest(ctx context.Context, uid uuid.UUID, events []EventInput) (IngestResult, error) {
	res := IngestResult{Rejected: []Rejected{}}
	if len(events) == 0 || len(events) > MaxBatch {
		return res, httpx.Validation(map[string]string{"events": "must contain 1 to 50 events"})
	}
	subj, err := s.Q.EnsureAnalyticsSubject(ctx, uid)
	if err != nil {
		return res, err
	}
	if subj.OptedOut {
		res.OptedOut = true
		return res, nil
	}
	var country, tier *string
	if p, err := s.Q.GetProfile(ctx, uid); err == nil {
		country = &p.CountryCode
	} else if !database.IsNotFound(err) {
		return res, err
	}
	if s.Tiers != nil {
		t, err := s.Tiers.Tier(ctx, uid)
		if err != nil {
			return res, err
		}
		tier = &t
	}
	now := s.now().UTC()
	perDay := map[time.Time]int32{}
	var first *time.Time
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		for i, e := range events {
			props, verr := ValidateEvent(e.Name, e.Properties)
			if verr == nil && e.ID == uuid.Nil {
				verr = errString("id is required")
			}
			if verr == nil && !platforms[e.Platform] {
				verr = errString("platform must be ios, android or web")
			}
			if verr == nil && e.AppVersion != nil && !reToken.MatchString(*e.AppVersion) {
				verr = errString("app_version must be a short identifier")
			}
			if verr != nil {
				res.Rejected = append(res.Rejected, Rejected{Index: i, Reason: verr.Error()})
				continue
			}
			at := e.OccurredAt.UTC()
			if at.IsZero() || at.After(now.Add(5*time.Minute)) || at.Before(now.Add(-7*24*time.Hour)) {
				at = now
			}
			b, _ := json.Marshal(props)
			n, err := q.InsertAnalyticsEvent(ctx, db.InsertAnalyticsEventParams{SubjectID: subj.SubjectID, ClientEventID: e.ID,
				EventName: e.Name, Properties: b, Platform: e.Platform, AppVersion: e.AppVersion, CountryCode: country, Tier: tier,
				OccurredAt: at})
			if err != nil {
				return err
			}
			if n == 0 {
				res.Duplicates++
				continue
			}
			res.Accepted++
			day := time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, time.UTC)
			perDay[day]++
			if first == nil || at.Before(*first) {
				a := at
				first = &a
			}
		}
		for day, n := range perDay {
			if err := q.UpsertDailyActive(ctx, db.UpsertDailyActiveParams{Day: day, SubjectID: subj.SubjectID, CountryCode: country,
				Tier: tier, EventCount: n}); err != nil {
				return err
			}
		}
		if first != nil {
			return q.MarkSubjectSeen(ctx, db.MarkSubjectSeenParams{SubjectID: subj.SubjectID, FirstSeenAt: first})
		}
		return nil
	})
	return res, err
}

type errString string

func (e errString) Error() string { return string(e) }

type Consent struct {
	Enabled bool `json:"enabled"`
}

func (s Service) GetConsent(ctx context.Context, uid uuid.UUID) (Consent, error) {
	subj, err := s.Q.GetAnalyticsSubject(ctx, uid)
	if database.IsNotFound(err) {
		return Consent{Enabled: true}, nil
	}
	return Consent{Enabled: !subj.OptedOut}, err
}

// SetConsent turns collection on or off. Turning it off also deletes the events already collected.
func (s Service) SetConsent(ctx context.Context, uid uuid.UUID, enabled bool) (Consent, error) {
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		subj, err := q.EnsureAnalyticsSubject(ctx, uid)
		if err != nil {
			return err
		}
		if _, err := q.SetAnalyticsOptOut(ctx, db.SetAnalyticsOptOutParams{UserID: uid, OptedOut: !enabled}); err != nil {
			return err
		}
		if !enabled {
			if err := q.DeleteSubjectEvents(ctx, subj.SubjectID); err != nil {
				return err
			}
			return q.DeleteSubjectDailyActive(ctx, subj.SubjectID)
		}
		return nil
	})
	return Consent{Enabled: enabled}, err
}

// Purge deletes raw events and daily rows older than the retention period (worker job).
func (s Service) Purge(ctx context.Context, retention time.Duration) (int64, error) {
	cutoff := s.now().UTC().Add(-retention)
	n, err := s.Q.DeleteEventsBefore(ctx, cutoff)
	if err != nil {
		return 0, err
	}
	m, err := s.Q.DeleteDailyActiveBefore(ctx, cutoff)
	return n + m, err
}

func cleanSteps(raw string) []string {
	out := []string{}
	for _, s := range strings.Split(raw, ",") {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return out
}
