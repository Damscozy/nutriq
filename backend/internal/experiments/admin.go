package experiments

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

// ---------- flags ----------

type Flag struct {
	Key               string      `json:"key"`
	Description       string      `json:"description"`
	Enabled           bool        `json:"enabled"`
	Environments      []string    `json:"environments"`
	Countries         []string    `json:"countries"`
	Tiers             []string    `json:"tiers"`
	RolloutPercentage int16       `json:"rollout_percentage"`
	AllowUserIDs      []uuid.UUID `json:"allow_user_ids"`
	DenyUserIDs       []uuid.UUID `json:"deny_user_ids"`
	UpdatedAt         time.Time   `json:"updated_at"`
}

func flagFromRow(f db.FeatureFlag) Flag {
	return Flag{Key: f.Key, Description: f.Description, Enabled: f.Enabled, Environments: f.Environments, Countries: f.Countries,
		Tiers: f.Tiers, RolloutPercentage: f.RolloutPercentage, AllowUserIDs: f.AllowUserIds, DenyUserIDs: f.DenyUserIds,
		UpdatedAt: f.UpdatedAt.UTC()}
}

// FlagInput creates (key required) or patches a flag. Nil fields keep their value.
type FlagInput struct {
	Key               string       `json:"key"`
	Description       *string      `json:"description"`
	Enabled           *bool        `json:"enabled"`
	Environments      *[]string    `json:"environments"`
	Countries         *[]string    `json:"countries"`
	Tiers             *[]string    `json:"tiers"`
	RolloutPercentage *int16       `json:"rollout_percentage"`
	AllowUserIDs      *[]uuid.UUID `json:"allow_user_ids"`
	DenyUserIDs       *[]uuid.UUID `json:"deny_user_ids"`
}

func (in FlagInput) apply(f *db.FeatureFlag) {
	if in.Description != nil {
		f.Description = httpx.CleanText(*in.Description, 300)
	}
	if in.Enabled != nil {
		f.Enabled = *in.Enabled
	}
	if in.Environments != nil {
		f.Environments = orEmpty(in.Environments)
	}
	if in.Countries != nil {
		f.Countries = upper(orEmpty(in.Countries))
	}
	if in.Tiers != nil {
		f.Tiers = orEmpty(in.Tiers)
	}
	if in.RolloutPercentage != nil {
		f.RolloutPercentage = *in.RolloutPercentage
	}
	if in.AllowUserIDs != nil {
		f.AllowUserIds = orEmpty(in.AllowUserIDs)
	}
	if in.DenyUserIDs != nil {
		f.DenyUserIds = orEmpty(in.DenyUserIDs)
	}
}

func validateFlag(f db.FeatureFlag) error {
	v := httpx.NewValidator()
	v.Check(reKey.MatchString(f.Key), "key", "must be lower case letters, digits, dots or underscores (2-63)")
	v.Check(f.RolloutPercentage >= 0 && f.RolloutPercentage <= 100, "rollout_percentage", "must be between 0 and 100")
	v.Check(len(f.AllowUserIds) <= 500 && len(f.DenyUserIds) <= 500, "allow_user_ids", "at most 500 users per list")
	validTargets(v, f.Environments, f.Countries, f.Tiers)
	return v.Err()
}

func (s Service) ListFlags(ctx context.Context) ([]Flag, error) {
	rows, err := s.Q.ListFeatureFlags(ctx)
	out := make([]Flag, 0, len(rows))
	for _, r := range rows {
		out = append(out, flagFromRow(r))
	}
	return out, err
}

func (s Service) CreateFlag(ctx context.Context, actor uuid.UUID, in FlagInput) (Flag, error) {
	f := db.FeatureFlag{Key: in.Key, Environments: []string{}, Countries: []string{}, Tiers: []string{},
		AllowUserIds: []uuid.UUID{}, DenyUserIds: []uuid.UUID{}}
	in.apply(&f)
	if err := validateFlag(f); err != nil {
		return Flag{}, err
	}
	var out Flag
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		if _, err := q.GetFeatureFlag(ctx, f.Key); err == nil {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "A flag with this key already exists.")
		}
		row, err := q.InsertFeatureFlag(ctx, db.InsertFeatureFlagParams{Key: f.Key, Description: f.Description, Enabled: f.Enabled,
			Environments: f.Environments, Countries: f.Countries, Tiers: f.Tiers, RolloutPercentage: f.RolloutPercentage,
			AllowUserIds: f.AllowUserIds, DenyUserIds: f.DenyUserIds, CreatedBy: &actor})
		if err != nil {
			return err
		}
		out = flagFromRow(row)
		return audit(ctx, q, "flag", f.Key, "created", actor, out)
	})
	return out, err
}

// UpdateFlag patches a flag. Turning `enabled` off is the rollback: it switches the flag off for everyone at once.
func (s Service) UpdateFlag(ctx context.Context, actor uuid.UUID, key string, in FlagInput) (Flag, error) {
	var out Flag
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		cur, err := q.GetFeatureFlag(ctx, key)
		if database.IsNotFound(err) {
			return httpx.ErrNotFound
		}
		if err != nil {
			return err
		}
		next := cur
		in.apply(&next)
		if err := validateFlag(next); err != nil {
			return err
		}
		row, err := q.UpdateFeatureFlag(ctx, db.UpdateFeatureFlagParams{Key: key, Description: next.Description, Enabled: next.Enabled,
			Environments: next.Environments, Countries: next.Countries, Tiers: next.Tiers, RolloutPercentage: next.RolloutPercentage,
			AllowUserIds: next.AllowUserIds, DenyUserIds: next.DenyUserIds, UpdatedBy: &actor})
		if err != nil {
			return err
		}
		out = flagFromRow(row)
		return audit(ctx, q, "flag", key, "updated", actor, map[string]any{"before": flagFromRow(cur), "after": out})
	})
	return out, err
}

// ---------- experiments ----------

type Experiment struct {
	ID                   uuid.UUID  `json:"id"`
	Key                  string     `json:"key"`
	Name                 string     `json:"name"`
	Hypothesis           string     `json:"hypothesis"`
	Status               string     `json:"status"`
	Variants             []Variant  `json:"variants"`
	AllocationPercentage int16      `json:"allocation_percentage"`
	Environments         []string   `json:"environments"`
	Countries            []string   `json:"countries"`
	Tiers                []string   `json:"tiers"`
	PrimaryMetric        string     `json:"primary_metric"`
	GuardrailMetrics     []string   `json:"guardrail_metrics"`
	WinningVariant       *string    `json:"winning_variant"`
	StartedAt            *time.Time `json:"started_at"`
	EndedAt              *time.Time `json:"ended_at"`
	UpdatedAt            time.Time  `json:"updated_at"`
}

func expFromRow(e db.Experiment) Experiment {
	return Experiment{ID: e.ID, Key: e.Key, Name: e.Name, Hypothesis: e.Hypothesis, Status: e.Status, Variants: ParseVariants(e.Variants),
		AllocationPercentage: e.AllocationPercentage, Environments: e.Environments, Countries: e.Countries, Tiers: e.Tiers,
		PrimaryMetric: e.PrimaryMetric, GuardrailMetrics: e.GuardrailMetrics, WinningVariant: e.WinningVariant,
		StartedAt: e.StartedAt, EndedAt: e.EndedAt, UpdatedAt: e.UpdatedAt.UTC()}
}

type ExperimentInput struct {
	Key                  string     `json:"key"`
	Name                 *string    `json:"name"`
	Hypothesis           *string    `json:"hypothesis"`
	Variants             *[]Variant `json:"variants"`
	AllocationPercentage *int16     `json:"allocation_percentage"`
	Environments         *[]string  `json:"environments"`
	Countries            *[]string  `json:"countries"`
	Tiers                *[]string  `json:"tiers"`
	PrimaryMetric        *string    `json:"primary_metric"`
	GuardrailMetrics     *[]string  `json:"guardrail_metrics"`
}

func (in ExperimentInput) apply(e *db.Experiment) {
	if in.Name != nil {
		e.Name = httpx.CleanText(*in.Name, 120)
	}
	if in.Hypothesis != nil {
		e.Hypothesis = httpx.CleanText(*in.Hypothesis, 1000)
	}
	if in.Variants != nil {
		b, _ := json.Marshal(orEmpty(in.Variants))
		e.Variants = b
	}
	if in.AllocationPercentage != nil {
		e.AllocationPercentage = *in.AllocationPercentage
	}
	if in.Environments != nil {
		e.Environments = orEmpty(in.Environments)
	}
	if in.Countries != nil {
		e.Countries = upper(orEmpty(in.Countries))
	}
	if in.Tiers != nil {
		e.Tiers = orEmpty(in.Tiers)
	}
	if in.PrimaryMetric != nil {
		e.PrimaryMetric = *in.PrimaryMetric
	}
	if in.GuardrailMetrics != nil {
		e.GuardrailMetrics = orEmpty(in.GuardrailMetrics)
	}
}

func validateExperiment(e db.Experiment) error {
	v := httpx.NewValidator()
	v.Check(reKey.MatchString(e.Key), "key", "must be lower case letters, digits, dots or underscores (2-63)")
	v.Check(e.Name != "", "name", "is required")
	vs := ParseVariants(e.Variants)
	v.Check(len(vs) >= 2 && len(vs) <= 5, "variants", "must have 2 to 5 variants")
	sum, seen, hasControl := 0, map[string]bool{}, false
	for _, x := range vs {
		v.Check(reVariant.MatchString(x.Key) && !seen[x.Key], "variants", "keys must be unique lower case names")
		v.Check(x.Weight > 0, "variants", "weights must be positive")
		seen[x.Key] = true
		hasControl = hasControl || x.Key == Control
		sum += x.Weight
	}
	v.Check(hasControl, "variants", "must include a control variant")
	v.Check(sum == 100, "variants", "weights must add up to 100")
	v.Check(e.AllocationPercentage >= 0 && e.AllocationPercentage <= 100, "allocation_percentage", "must be between 0 and 100")
	v.Check(reMetric.MatchString(e.PrimaryMetric), "primary_metric", "is required (lower case name)")
	v.Check(len(e.GuardrailMetrics) <= 10, "guardrail_metrics", "at most 10")
	for _, m := range e.GuardrailMetrics {
		v.Check(reMetric.MatchString(m) && m != e.PrimaryMetric, "guardrail_metrics", "must be lower case names other than the primary metric")
	}
	validTargets(v, e.Environments, e.Countries, e.Tiers)
	return v.Err()
}

func (s Service) ListExperiments(ctx context.Context) ([]Experiment, error) {
	rows, err := s.Q.ListExperiments(ctx)
	out := make([]Experiment, 0, len(rows))
	for _, r := range rows {
		out = append(out, expFromRow(r))
	}
	return out, err
}

func (s Service) GetExperiment(ctx context.Context, key string) (Experiment, error) {
	e, err := s.Q.GetExperimentByKey(ctx, key)
	if database.IsNotFound(err) {
		return Experiment{}, httpx.ErrNotFound
	}
	return expFromRow(e), err
}

func (s Service) CreateExperiment(ctx context.Context, actor uuid.UUID, in ExperimentInput) (Experiment, error) {
	e := db.Experiment{Key: in.Key, AllocationPercentage: 100, Environments: []string{}, Countries: []string{}, Tiers: []string{},
		GuardrailMetrics: []string{}, Variants: json.RawMessage(`[]`)}
	in.apply(&e)
	if err := validateExperiment(e); err != nil {
		return Experiment{}, err
	}
	var out Experiment
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		if _, err := q.GetExperimentByKey(ctx, e.Key); err == nil {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "An experiment with this key already exists.")
		}
		row, err := q.InsertExperiment(ctx, db.InsertExperimentParams{Key: e.Key, Name: e.Name, Hypothesis: e.Hypothesis,
			Variants: e.Variants, AllocationPercentage: e.AllocationPercentage, Environments: e.Environments, Countries: e.Countries,
			Tiers: e.Tiers, PrimaryMetric: e.PrimaryMetric, GuardrailMetrics: e.GuardrailMetrics, CreatedBy: &actor})
		if err != nil {
			return err
		}
		out = expFromRow(row)
		return audit(ctx, q, "experiment", e.Key, "created", actor, out)
	})
	return out, err
}

func (s Service) save(ctx context.Context, q *db.Queries, e db.Experiment, actor uuid.UUID) (db.Experiment, error) {
	return q.UpdateExperiment(ctx, db.UpdateExperimentParams{ID: e.ID, Name: e.Name, Hypothesis: e.Hypothesis, Variants: e.Variants,
		AllocationPercentage: e.AllocationPercentage, Environments: e.Environments, Countries: e.Countries, Tiers: e.Tiers,
		PrimaryMetric: e.PrimaryMetric, GuardrailMetrics: e.GuardrailMetrics, Status: e.Status, WinningVariant: e.WinningVariant,
		StartedAt: e.StartedAt, EndedAt: e.EndedAt, UpdatedBy: &actor})
}

// UpdateExperiment edits a draft. Once started, only name and hypothesis may change: changing variants, weights,
// targeting or metrics mid-run would bias the results.
func (s Service) UpdateExperiment(ctx context.Context, actor uuid.UUID, key string, in ExperimentInput) (Experiment, error) {
	var out Experiment
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		cur, err := q.GetExperimentByKeyForUpdate(ctx, key)
		if database.IsNotFound(err) {
			return httpx.ErrNotFound
		}
		if err != nil {
			return err
		}
		structural := in.Variants != nil || in.AllocationPercentage != nil || in.Environments != nil || in.Countries != nil ||
			in.Tiers != nil || in.PrimaryMetric != nil || in.GuardrailMetrics != nil
		if structural && cur.Status != "draft" {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Only name and hypothesis can change after an experiment starts.")
		}
		next := cur
		in.apply(&next)
		if err := validateExperiment(next); err != nil {
			return err
		}
		row, err := s.save(ctx, q, next, actor)
		if err != nil {
			return err
		}
		out = expFromRow(row)
		return audit(ctx, q, "experiment", key, "updated", actor, map[string]any{"before": expFromRow(cur), "after": out})
	})
	return out, err
}

// Transition moves an experiment through its lifecycle:
// start (draft|paused → running), pause (running → paused), complete (running|paused → completed, with a winner),
// rollback (running|paused|completed → rolled_back: everyone sees control at once).
func (s Service) Transition(ctx context.Context, actor uuid.UUID, key, action string, winner *string) (Experiment, error) {
	allowed := map[string][]string{"start": {"draft", "paused"}, "pause": {"running"}, "complete": {"running", "paused"},
		"rollback": {"running", "paused", "completed"}}
	target := map[string]string{"start": "running", "pause": "paused", "complete": "completed", "rollback": "rolled_back"}
	from, ok := allowed[action]
	if !ok {
		return Experiment{}, httpx.ErrNotFound
	}
	var out Experiment
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		e, err := q.GetExperimentByKeyForUpdate(ctx, key)
		if database.IsNotFound(err) {
			return httpx.ErrNotFound
		}
		if err != nil {
			return err
		}
		if !slices.Contains(from, e.Status) {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Cannot "+action+" an experiment that is "+e.Status+".")
		}
		prev := e.Status
		now := s.now()
		e.Status = target[action]
		switch action {
		case "start":
			if e.StartedAt == nil {
				e.StartedAt = &now
			}
		case "complete":
			w := Control
			if winner != nil {
				w = *winner
			}
			known := false
			for _, v := range ParseVariants(e.Variants) {
				known = known || v.Key == w
			}
			if !known {
				return httpx.Validation(map[string]string{"winning_variant": "must be one of the experiment's variants"})
			}
			e.WinningVariant = &w
			e.EndedAt = &now
		case "rollback":
			e.WinningVariant = nil
			e.EndedAt = &now
		}
		row, err := s.save(ctx, q, e, actor)
		if err != nil {
			return err
		}
		out = expFromRow(row)
		return audit(ctx, q, "experiment", key, action, actor, map[string]any{"from": prev, "to": e.Status, "winning_variant": e.WinningVariant})
	})
	return out, err
}

type MetricResult struct {
	ConvertedUsers int64   `json:"converted_users"`
	TotalValue     float64 `json:"total_value"`
	// ConversionRate is converted exposed users / exposed users. No significance test is computed.
	ConversionRate *float64 `json:"conversion_rate"`
}

type VariantResult struct {
	Variant  string                  `json:"variant"`
	Assigned int64                   `json:"assigned"`
	Exposed  int64                   `json:"exposed"`
	Metrics  map[string]MetricResult `json:"metrics"`
}

type Results struct {
	Experiment Experiment      `json:"experiment"`
	Variants   []VariantResult `json:"variants"`
}

// Results aggregates assignments, exposures and conversions per variant. Counts only: no user-level data.
func (s Service) Results(ctx context.Context, key string) (Results, error) {
	e, err := s.Q.GetExperimentByKey(ctx, key)
	if database.IsNotFound(err) {
		return Results{}, httpx.ErrNotFound
	}
	if err != nil {
		return Results{}, err
	}
	counts, err := s.Q.ExperimentVariantCounts(ctx, e.ID)
	if err != nil {
		return Results{}, err
	}
	metrics, err := s.Q.ExperimentMetricResults(ctx, e.ID)
	if err != nil {
		return Results{}, err
	}
	byVariant := map[string]*VariantResult{}
	out := Results{Experiment: expFromRow(e), Variants: []VariantResult{}}
	for _, v := range ParseVariants(e.Variants) {
		out.Variants = append(out.Variants, VariantResult{Variant: v.Key, Metrics: map[string]MetricResult{}})
	}
	for i := range out.Variants {
		byVariant[out.Variants[i].Variant] = &out.Variants[i]
	}
	for _, c := range counts {
		if r := byVariant[c.Variant]; r != nil {
			r.Assigned, r.Exposed = c.Assigned, c.Exposed
		}
	}
	for _, m := range metrics {
		r := byVariant[m.Variant]
		if r == nil {
			continue
		}
		mr := MetricResult{ConvertedUsers: m.ConvertedUsers, TotalValue: m.TotalValue}
		if r.Exposed > 0 {
			rate := float64(m.ConvertedUsers) / float64(r.Exposed)
			mr.ConversionRate = &rate
		}
		r.Metrics[m.Metric] = mr
	}
	return out, nil
}
