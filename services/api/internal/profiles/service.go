package profiles

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
)

type Service struct {
	Q   *db.Queries
	Tx  database.TxRunner
	Now func() time.Time
}

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// Get returns the stored profile, or a default one derived from the user if none exists yet.
func (s Service) Get(ctx context.Context, userID uuid.UUID) (Profile, error) {
	p, err := s.Q.GetProfile(ctx, userID)
	if err == nil {
		return FromRow(p), nil
	}
	if !database.IsNotFound(err) {
		return Profile{}, err
	}
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return Profile{}, err
	}
	d := Default(u.FirstName)
	d.UpdatedAt = u.UpdatedAt.UTC()
	return d, nil
}

var readOnlyFields = map[string]bool{"updated_at": true}

// Patch applies a partial update. Returns the updated profile and plan ids flagged for revalidation when the
// diet type (a critical restriction) changed.
func (s Service) Patch(ctx context.Context, userID uuid.UUID, raw json.RawMessage) (Profile, []uuid.UUID, error) {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		return Profile{}, nil, httpx.BadRequest("Request body must be a JSON object.")
	}
	for k := range fields {
		if readOnlyFields[k] {
			return Profile{}, nil, httpx.Validation(map[string]string{k: "is read-only"})
		}
	}
	current, err := s.Get(ctx, userID)
	if err != nil {
		return Profile{}, nil, err
	}
	// Decode into a fresh value seeded via JSON so pointer fields are not shared with `current`
	// (json.Decode writes through existing non-nil pointers).
	currentDiet := deref(current.DietType)
	var next Profile
	seed, _ := json.Marshal(current)
	_ = json.Unmarshal(seed, &next)
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&next); err != nil {
		if strings.HasPrefix(err.Error(), "json: unknown field ") {
			f := strings.Trim(strings.TrimPrefix(err.Error(), "json: unknown field "), `"`)
			return Profile{}, nil, httpx.Validation(map[string]string{f: "is not a recognised field"})
		}
		return Profile{}, nil, httpx.Validation(map[string]string{"body": "contains a value of the wrong type"})
	}
	if next.MealSlots == nil {
		next.MealSlots = []MealSlotConfig{}
	}
	next.Normalise()
	v := httpx.NewValidator()
	next.Validate(v, "", s.now())
	if err := v.Err(); err != nil {
		return Profile{}, nil, err
	}
	dietChanged := currentDiet != deref(next.DietType)
	var saved db.Profile
	var flagged []uuid.UUID
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		var err error
		saved, err = q.UpsertProfile(ctx, next.ToParams(userID))
		if err != nil {
			return err
		}
		if err := q.UpdateUserFirstName(ctx, db.UpdateUserFirstNameParams{ID: userID, FirstName: next.FirstName}); err != nil {
			return err
		}
		if dietChanged {
			flagged, err = q.FlagPlansForRevalidation(ctx, userID)
		}
		return err
	})
	if err != nil {
		return Profile{}, nil, err
	}
	return FromRow(saved), flagged, nil
}

// Targets returns the user's nutrition targets (incomplete profiles yield method "incomplete_profile").
func (s Service) Targets(ctx context.Context, userID uuid.UUID) (nutrition.Targets, error) {
	p, err := s.Q.GetProfile(ctx, userID)
	if err != nil {
		if database.IsNotFound(err) {
			return nutrition.Calculate(nutrition.Inputs{}, s.now()), nil
		}
		return nutrition.Targets{}, err
	}
	return TargetsFor(p, s.now()), nil
}

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}
