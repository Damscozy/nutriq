package experiments

import (
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"slices"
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
	Env   string
	Now   func() time.Time
}

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

var (
	reKey      = regexp.MustCompile(`^[a-z][a-z0-9_.]{1,62}$`)
	reVariant  = regexp.MustCompile(`^[a-z][a-z0-9_]{0,30}$`)
	reMetric   = regexp.MustCompile(`^[a-z][a-z0-9_]{1,62}$`)
	reCountry  = regexp.MustCompile(`^[A-Z]{2}$`)
	knownTiers = []string{"free", "plus", "premium"}
	knownEnvs  = []string{"development", "test", "staging", "production"}
	ErrUnknown = httpx.NewError(http.StatusNotFound, httpx.CodeNotFound, "Unknown experiment.")
)

func (s Service) subject(ctx context.Context, uid uuid.UUID) (Subject, error) {
	sub := Subject{UserID: uid, Env: s.Env, Country: "NG", Tier: "free"}
	var p db.Profile
	var hasProfile bool
	reads := []func() error{database.IntoFound(&p, &hasProfile, func() (db.Profile, error) { return s.Q.GetProfile(ctx, uid) })}
	if s.Tiers != nil {
		reads = append(reads, database.Into(&sub.Tier, func() (string, error) { return s.Tiers.Tier(ctx, uid) }))
	}
	if err := database.Together(s.Q, reads...); err != nil {
		return sub, err
	}
	if hasProfile {
		sub.Country = p.CountryCode
	}
	return sub, nil
}

// ---------- user side ----------

type Assignment struct {
	Variant  string `json:"variant"`
	Enrolled bool   `json:"enrolled"`
	Status   string `json:"status"`
}

type Evaluation struct {
	Flags       map[string]bool       `json:"flags"`
	Experiments map[string]Assignment `json:"experiments"`
}

// Evaluate returns every flag and live experiment for the user. A running experiment enrols eligible users on
// first evaluation and stores the assignment, so it never changes for them afterwards.
func (s Service) Evaluate(ctx context.Context, uid uuid.UUID) (Evaluation, error) {
	var sub Subject
	var flags []db.FeatureFlag
	var exps []db.Experiment
	err := database.Together(s.Q,
		database.Into(&sub, func() (Subject, error) { return s.subject(ctx, uid) }),
		database.Into(&flags, func() ([]db.FeatureFlag, error) { return s.Q.ListFeatureFlags(ctx) }),
		database.Into(&exps, func() ([]db.Experiment, error) { return s.Q.ListLiveExperiments(ctx) }))
	if err != nil {
		return Evaluation{}, err
	}
	out := Evaluation{Flags: map[string]bool{}, Experiments: map[string]Assignment{}}
	for _, f := range flags {
		out.Flags[f.Key] = EvaluateFlag(f, sub)
	}
	for _, e := range exps {
		a, err := s.assign(ctx, s.Q, e, sub)
		if err != nil {
			return out, err
		}
		out.Experiments[e.Key] = a
	}
	return out, nil
}

func (s Service) assign(ctx context.Context, q *db.Queries, e db.Experiment, sub Subject) (Assignment, error) {
	switch e.Status {
	case "rolled_back":
		return Assignment{Variant: Control, Status: e.Status}, nil
	case "completed":
		v := Control
		if e.WinningVariant != nil {
			v = *e.WinningVariant
		}
		return Assignment{Variant: v, Status: e.Status}, nil
	}
	stored, err := q.GetExperimentAssignment(ctx, db.GetExperimentAssignmentParams{ExperimentID: e.ID, UserID: sub.UserID})
	if err == nil {
		return Assignment{Variant: stored, Enrolled: true, Status: e.Status}, nil
	}
	if !database.IsNotFound(err) {
		return Assignment{}, err
	}
	if e.Status != "running" {
		// Paused: nobody new is enrolled.
		return Assignment{Variant: Control, Status: e.Status}, nil
	}
	v, enrolled := PickVariant(e, sub)
	if !enrolled {
		return Assignment{Variant: Control, Status: e.Status}, nil
	}
	v, err = q.InsertExperimentAssignment(ctx, db.InsertExperimentAssignmentParams{ExperimentID: e.ID, UserID: sub.UserID, Variant: v})
	if err != nil {
		return Assignment{}, err
	}
	return Assignment{Variant: v, Enrolled: true, Status: e.Status}, nil
}

// RecordExposure notes that an enrolled user saw the experience. Only running experiments record.
func (s Service) RecordExposure(ctx context.Context, uid uuid.UUID, key string) (bool, error) {
	e, err := s.Q.GetExperimentByKey(ctx, key)
	if database.IsNotFound(err) || (err == nil && e.Status == "draft") {
		return false, ErrUnknown
	}
	if err != nil || e.Status != "running" {
		return false, err
	}
	v, err := s.Q.GetExperimentAssignment(ctx, db.GetExperimentAssignmentParams{ExperimentID: e.ID, UserID: uid})
	if database.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, s.Q.RecordExposure(ctx, db.RecordExposureParams{ExperimentID: e.ID, UserID: uid, Variant: v})
}

type ConversionInput struct {
	Metric         string   `json:"metric"`
	Value          *float64 `json:"value"`
	IdempotencyKey string   `json:"idempotency_key"`
}

// RecordConversion stores a conversion for an enrolled user. The metric must be one the experiment declared.
func (s Service) RecordConversion(ctx context.Context, uid uuid.UUID, key string, in ConversionInput) (bool, error) {
	e, err := s.Q.GetExperimentByKey(ctx, key)
	if database.IsNotFound(err) || (err == nil && e.Status == "draft") {
		return false, ErrUnknown
	}
	if err != nil {
		return false, err
	}
	v := httpx.NewValidator()
	v.Check(in.Metric == e.PrimaryMetric || slices.Contains(e.GuardrailMetrics, in.Metric), "metric", "is not a metric of this experiment")
	v.Check(in.Value == nil || (*in.Value >= 0 && *in.Value <= 1e9), "value", "must be between 0 and 1e9")
	in.IdempotencyKey = strings.TrimSpace(in.IdempotencyKey)
	v.Check(in.IdempotencyKey != "" && len(in.IdempotencyKey) <= 100, "idempotency_key", "is required (max 100 characters)")
	if err := v.Err(); err != nil {
		return false, err
	}
	if e.Status != "running" {
		return false, nil
	}
	variant, err := s.Q.GetExperimentAssignment(ctx, db.GetExperimentAssignmentParams{ExperimentID: e.ID, UserID: uid})
	if database.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	value := 1.0
	if in.Value != nil {
		value = *in.Value
	}
	n, err := s.Q.RecordConversion(ctx, db.RecordConversionParams{ExperimentID: e.ID, UserID: uid, Variant: variant,
		Metric: in.Metric, Value: value, IdempotencyKey: in.IdempotencyKey})
	return n > 0, err
}

// IsEnabled is for server-side checks of a flag. Unknown flags are off.
func (s Service) IsEnabled(ctx context.Context, uid uuid.UUID, key string) (bool, error) {
	var f db.FeatureFlag
	var exists bool
	var sub Subject
	err := database.Together(s.Q,
		database.IntoFound(&f, &exists, func() (db.FeatureFlag, error) { return s.Q.GetFeatureFlag(ctx, key) }),
		database.Into(&sub, func() (Subject, error) { return s.subject(ctx, uid) }))
	if err != nil {
		return false, err
	}
	return exists && EvaluateFlag(f, sub), nil
}

// ---------- shared validation ----------

func validTargets(v *httpx.Validator, envs, countries, tiers []string) {
	for _, e := range envs {
		v.Check(slices.Contains(knownEnvs, e), "environments", "must be development, test, staging or production")
	}
	for _, c := range countries {
		v.Check(reCountry.MatchString(c), "countries", "must be 2-letter country codes")
	}
	for _, t := range tiers {
		v.Check(slices.Contains(knownTiers, t), "tiers", "must be free, plus or premium")
	}
	v.Check(len(envs) <= 4 && len(countries) <= 50 && len(tiers) <= 3, "targeting", "has too many entries")
}

func orEmpty[T any](p *[]T) []T {
	if p == nil || *p == nil {
		return []T{}
	}
	return *p
}

func upper(in []string) []string {
	out := make([]string, len(in))
	for i, s := range in {
		out[i] = strings.ToUpper(strings.TrimSpace(s))
	}
	return out
}

func audit(ctx context.Context, q *db.Queries, entity, key, action string, actor uuid.UUID, changes any) error {
	b, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	return q.InsertFlagAudit(ctx, db.InsertFlagAuditParams{Entity: entity, EntityKey: key, Action: action, ActorUserID: &actor, Changes: b})
}

type AuditEntry struct {
	ID          uuid.UUID       `json:"id"`
	Action      string          `json:"action"`
	ActorUserID *uuid.UUID      `json:"actor_user_id"`
	Changes     json.RawMessage `json:"changes"`
	CreatedAt   time.Time       `json:"created_at"`
}

func (s Service) Audit(ctx context.Context, entity, key string) ([]AuditEntry, error) {
	rows, err := s.Q.ListFlagAudit(ctx, db.ListFlagAuditParams{Entity: entity, EntityKey: key, Limit: 100})
	if err != nil {
		return nil, err
	}
	out := make([]AuditEntry, 0, len(rows))
	for _, r := range rows {
		out = append(out, AuditEntry{ID: r.ID, Action: r.Action, ActorUserID: r.ActorUserID, Changes: r.Changes, CreatedAt: r.CreatedAt.UTC()})
	}
	return out, nil
}
