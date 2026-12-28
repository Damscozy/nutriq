package profiles

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
)

// Change sources recorded in profile_change_log.
const (
	SourceOnboarding = "onboarding"
	SourceProfile    = "profile"
	SourceAssistant  = "assistant"
)

// Section names (URL segments of PATCH /profile/{section}).
const (
	SecPersonal     = "personal"
	SecMeasurements = "measurements"
	SecGoals        = "goals"
	SecActivity     = "activity"
	SecPreferences  = "preferences"
	SecRestrictions = "restrictions"
	SecAllergies    = "allergies"
	SecMealRoutine  = "meal-routine"
	SecBudget       = "budget"
	SecSettings     = "settings"
)

// Sections lists every editable section in onboarding order.
var Sections = []string{SecPersonal, SecMeasurements, SecGoals, SecActivity, SecPreferences, SecRestrictions,
	SecAllergies, SecMealRoutine, SecBudget, SecSettings}

// ErrUnknownSection is returned for an unknown section name.
var ErrUnknownSection = httpx.NewError(http.StatusNotFound, httpx.CodeNotFound, "Unknown profile section.")

// section is one allow-listed slice of the profile.
type section interface {
	normalise()
	validate(v *httpx.Validator, f func(string) string, now time.Time)
}

func (s *Personal) normalise()            { s.Normalise() }
func (s *Measurements) normalise()        { s.Normalise() }
func (s *Goals) normalise()               { s.Normalise() }
func (s *Activity) normalise()            { s.Normalise() }
func (s *FoodPreferences) normalise()     { s.Normalise() }
func (s *DietaryRestrictions) normalise() { s.Normalise() }
func (s *Allergies) normalise()           { s.Normalise() }
func (s *MealRoutine) normalise()         { s.Normalise() }
func (s *Budget) normalise()              { s.Normalise() }
func (s *Settings) normalise()            { s.Normalise() }

func (s *Personal) validate(v *httpx.Validator, f func(string) string, now time.Time) {
	s.Validate(v, f, now)
}
func (s *Measurements) validate(v *httpx.Validator, f func(string) string, _ time.Time) {
	s.Validate(v, f)
}
func (s *Goals) validate(v *httpx.Validator, f func(string) string, _ time.Time)    { s.Validate(v, f) }
func (s *Activity) validate(v *httpx.Validator, f func(string) string, _ time.Time) { s.Validate(v, f) }
func (s *FoodPreferences) validate(v *httpx.Validator, f func(string) string, _ time.Time) {
	s.Validate(v, f)
}
func (s *DietaryRestrictions) validate(v *httpx.Validator, f func(string) string, _ time.Time) {
	s.Validate(v, f)
}
func (s *Allergies) validate(v *httpx.Validator, f func(string) string, _ time.Time) {
	s.Validate(v, f)
}
func (s *MealRoutine) validate(v *httpx.Validator, f func(string) string, _ time.Time) {
	s.Validate(v, f)
}
func (s *Budget) validate(v *httpx.Validator, f func(string) string, _ time.Time)   { s.Validate(v, f) }
func (s *Settings) validate(v *httpx.Validator, f func(string) string, _ time.Time) { s.Validate(v, f) }

// slot returns a pointer to the profile's embedded value for a section name.
func slot(p *Profile, name string) section {
	switch name {
	case SecPersonal:
		return &p.Personal
	case SecMeasurements:
		return &p.Measurements
	case SecGoals:
		return &p.Goals
	case SecActivity:
		return &p.Activity
	case SecPreferences:
		return &p.FoodPreferences
	case SecRestrictions:
		return &p.DietaryRestrictions
	case SecAllergies:
		return &p.Allergies
	case SecMealRoutine:
		return &p.MealRoutine
	case SecBudget:
		return &p.Budget
	case SecSettings:
		return &p.Settings
	}
	return nil
}

// ValidSection reports whether name is a known section.
func ValidSection(name string) bool { return slices.Contains(Sections, name) }

// Update is one section's raw JSON body.
type Update struct {
	Section string
	Raw     json.RawMessage
}

type Service struct {
	Q   *db.Queries
	Tx  database.TxRunner
	Now func() time.Time
	// Regions, when set, limits newly chosen countries and currencies to the supported ones (Phase 11). A value
	// the user already has is kept even if its region was disabled later.
	Regions RegionChecker
}

// RegionChecker is implemented by regions.Service.
type RegionChecker interface {
	SupportedCountry(ctx context.Context, code string) (bool, error)
	SupportedCurrency(ctx context.Context, code string) (bool, error)
}

func (s Service) checkRegion(ctx context.Context, v *httpx.Validator, current, next Profile, f func(section, field string) string) error {
	if s.Regions == nil {
		return nil
	}
	if next.CountryCode != current.CountryCode {
		ok, err := s.Regions.SupportedCountry(ctx, next.CountryCode)
		if err != nil {
			return err
		}
		v.Check(ok, f(SecPersonal, "country_code"), "is not a supported country")
	}
	if next.Currency != current.Currency {
		ok, err := s.Regions.SupportedCurrency(ctx, next.Currency)
		if err != nil {
			return err
		}
		v.Check(ok, f(SecBudget, "currency"), "is not a supported currency")
	}
	return nil
}

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// Get returns the full profile (core row + allergies, restrictions and food preferences). Users without a stored
// profile get defaults; the allergy status of a default profile is "unknown".
func (s Service) Get(ctx context.Context, userID uuid.UUID) (Profile, error) {
	return load(ctx, s.Q, userID)
}

func load(ctx context.Context, q *db.Queries, userID uuid.UUID) (Profile, error) {
	var u db.User
	var row db.Profile
	var hasUser, hasProfile bool
	var rs []db.UserDietaryRestriction
	var as []db.UserAllergy
	var fps []db.UserFoodPreference
	err := database.Together(q,
		database.IntoFound(&u, &hasUser, func() (db.User, error) { return q.GetUserByID(ctx, userID) }),
		database.IntoFound(&row, &hasProfile, func() (db.Profile, error) { return q.GetProfile(ctx, userID) }),
		database.Into(&rs, func() ([]db.UserDietaryRestriction, error) { return q.ListDietaryRestrictions(ctx, userID) }),
		database.Into(&as, func() ([]db.UserAllergy, error) { return q.ListAllergies(ctx, userID) }),
		database.Into(&fps, func() ([]db.UserFoodPreference, error) { return q.ListFoodPreferences(ctx, userID) }))
	if err != nil {
		return Profile{}, err
	}
	if !hasUser {
		return Profile{}, httpx.ErrUnauthenticated
	}
	p := Default(u.FullName)
	p.UpdatedAt = u.UpdatedAt.UTC()
	if hasProfile {
		p = FromRow(row, u.FullName)
	}
	for _, r := range rs {
		p.DietaryRestrictions.DietaryRestrictions = append(p.DietaryRestrictions.DietaryRestrictions, DietaryRestriction{Restriction: r.Restriction, Details: r.Details})
	}
	for _, a := range as {
		p.Allergies.Allergies = append(p.Allergies.Allergies, Allergy{Allergen: a.Allergen, CustomName: a.CustomName, Severity: a.Severity, Notes: a.Notes})
	}
	for _, f := range fps {
		if f.PreferenceType == "category" {
			p.FoodCategories = append(p.FoodCategories, f.Value)
		} else {
			p.Cuisines = append(p.Cuisines, f.Value)
		}
	}
	return p, nil
}

// decodeOnto strictly decodes raw onto a copy of the current section value, so omitted fields keep their current
// values (PATCH semantics) and unknown fields are rejected (no mass assignment).
func decodeOnto(dst section, raw json.RawMessage, prefix string) error {
	if len(bytes.TrimSpace(raw)) == 0 || bytes.TrimSpace(raw)[0] != '{' {
		return httpx.Validation(map[string]string{strings.TrimSuffix(prefix, ".") + "body": "must be a JSON object"})
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		if strings.HasPrefix(err.Error(), "json: unknown field ") {
			f := strings.Trim(strings.TrimPrefix(err.Error(), "json: unknown field "), `"`)
			return httpx.Validation(map[string]string{prefix + f: "is not a recognised field"})
		}
		field := "body"
		var te *json.UnmarshalTypeError
		if errors.As(err, &te) && te.Field != "" {
			field = te.Field
		}
		return httpx.Validation(map[string]string{prefix + field: "has the wrong type"})
	}
	return nil
}

// clone deep-copies a profile via JSON so decoding never writes through shared pointers.
func clone(p Profile) Profile {
	var out Profile
	b, _ := json.Marshal(p)
	_ = json.Unmarshal(b, &out)
	out.UpdatedAt, out.OnboardingCompletedAt, out.FirstName = p.UpdatedAt, p.OnboardingCompletedAt, p.FirstName
	return out
}

// changedFields lists the JSON field names whose values differ between two section values.
func changedFields(a, b section) []string {
	var ma, mb map[string]json.RawMessage
	ba, _ := json.Marshal(a)
	bb, _ := json.Marshal(b)
	_ = json.Unmarshal(ba, &ma)
	_ = json.Unmarshal(bb, &mb)
	out := []string{}
	for k, v := range mb {
		if !bytes.Equal(ma[k], v) {
			out = append(out, k)
		}
	}
	sort.Strings(out)
	return out
}

// Result is returned by every profile write.
type Result struct {
	Profile      Profile     `json:"profile"`
	PlansFlagged []uuid.UUID `json:"plans_flagged"`
	Changed      []string    `json:"changed_sections"`
}

// Apply validates and saves one or more sections atomically. withPrefix puts the section name in front of field
// names in validation errors (used by PUT /profile and onboarding step 6). Changes to allergies or dietary
// restrictions flag existing meal plans for revalidation in the same transaction, so they take effect immediately.
func (s Service) Apply(ctx context.Context, userID uuid.UUID, updates []Update, source string, withPrefix bool) (Result, error) {
	current, err := load(ctx, s.Q, userID)
	if err != nil {
		return Result{}, err
	}
	next := clone(current)
	v := httpx.NewValidator()
	for _, u := range updates {
		dst := slot(&next, u.Section)
		if dst == nil {
			return Result{}, ErrUnknownSection
		}
		prefix := ""
		if withPrefix {
			prefix = strings.ReplaceAll(u.Section, "-", "_") + "."
		}
		if err := decodeOnto(dst, u.Raw, prefix); err != nil {
			return Result{}, err
		}
		dst.normalise()
		dst.validate(v, func(f string) string { return prefix + f }, s.now())
	}
	if v.Valid() {
		err := s.checkRegion(ctx, v, current, next, func(section, field string) string {
			if withPrefix {
				return strings.ReplaceAll(section, "-", "_") + "." + field
			}
			return field
		})
		if err != nil {
			return Result{}, err
		}
	}
	if err := v.Err(); err != nil {
		return Result{}, err
	}
	return s.save(ctx, userID, current, next, source)
}

func (s Service) save(ctx context.Context, userID uuid.UUID, current, next Profile, source string) (Result, error) {
	res := Result{PlansFlagged: []uuid.UUID{}, Changed: []string{}}
	changes := map[string][]string{}
	for _, name := range Sections {
		if f := changedFields(slot(&current, name), slot(&next, name)); len(f) > 0 {
			changes[name] = f
			res.Changed = append(res.Changed, name)
		}
	}
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		if _, err := q.UpsertProfile(ctx, next.ToParams(userID)); err != nil {
			return err
		}
		if changes[SecPersonal] != nil && slices.Contains(changes[SecPersonal], "full_name") {
			if err := q.UpdateUserName(ctx, db.UpdateUserNameParams{ID: userID, FullName: next.FullName, FirstName: FirstNameOf(next.FullName)}); err != nil {
				return err
			}
		}
		if changes[SecMeasurements] != nil && next.WeightKg != nil {
			// Keep history instead of overwriting: every measurement change is a new row.
			if _, err := q.RecordBodyMeasurement(ctx, db.RecordBodyMeasurementParams{UserID: userID, WeightKg: *next.WeightKg,
				HeightCm: next.HeightCm, TargetWeightKg: next.TargetWeightKg, Source: measurementSource(source)}); err != nil {
				return err
			}
		}
		if changes[SecPreferences] != nil {
			if err := replaceFoodPreferences(ctx, q, userID, next.FoodPreferences); err != nil {
				return err
			}
		}
		if changes[SecRestrictions] != nil {
			if err := q.DeleteDietaryRestrictions(ctx, userID); err != nil {
				return err
			}
			for _, r := range next.DietaryRestrictions.DietaryRestrictions {
				if _, err := q.InsertDietaryRestriction(ctx, db.InsertDietaryRestrictionParams{UserID: userID, Restriction: r.Restriction, Details: r.Details}); err != nil {
					return err
				}
			}
		}
		if changes[SecAllergies] != nil {
			if err := q.DeleteAllergies(ctx, userID); err != nil {
				return err
			}
			for _, a := range next.Allergies.Allergies {
				if _, err := q.InsertAllergy(ctx, db.InsertAllergyParams{UserID: userID, Allergen: a.Allergen, CustomName: a.CustomName, Severity: a.Severity, Notes: a.Notes}); err != nil {
					return err
				}
			}
		}
		if changes[SecRestrictions] != nil || changes[SecAllergies] != nil {
			ids, err := q.FlagPlansForRevalidation(ctx, userID)
			if err != nil {
				return err
			}
			res.PlansFlagged = ids
		}
		for _, name := range res.Changed {
			if name == SecSettings {
				continue // theme / water target are not important profile changes
			}
			// Field names only: values (e.g. allergies) are never written to the change log.
			if err := q.LogProfileChange(ctx, db.LogProfileChangeParams{UserID: userID, Section: name, Fields: changes[name], Source: source}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return Result{}, err
	}
	res.Profile, err = load(ctx, s.Q, userID)
	return res, err
}

func measurementSource(source string) string {
	if source == SourceOnboarding {
		return "onboarding"
	}
	return "profile"
}

func replaceFoodPreferences(ctx context.Context, q *db.Queries, userID uuid.UUID, fp FoodPreferences) error {
	if err := q.DeleteFoodPreferences(ctx, userID); err != nil {
		return err
	}
	for _, c := range fp.FoodCategories {
		if err := q.InsertFoodPreference(ctx, db.InsertFoodPreferenceParams{UserID: userID, PreferenceType: "category", Value: c}); err != nil {
			return err
		}
	}
	for _, c := range fp.Cuisines {
		if err := q.InsertFoodPreference(ctx, db.InsertFoodPreferenceParams{UserID: userID, PreferenceType: "cuisine", Value: c}); err != nil {
			return err
		}
	}
	return nil
}

// Replace implements PUT /profile: every section must be present and all are saved in one transaction.
func (s Service) Replace(ctx context.Context, userID uuid.UUID, raw map[string]json.RawMessage) (Result, error) {
	v := httpx.NewValidator()
	for k := range raw {
		if !ValidSection(strings.ReplaceAll(k, "_", "-")) {
			v.Add(k, "is not a recognised profile section")
		}
	}
	updates := []Update{}
	for _, name := range Sections {
		body, ok := raw[strings.ReplaceAll(name, "-", "_")]
		if !ok {
			if name != SecSettings {
				v.Add(strings.ReplaceAll(name, "-", "_"), "is required")
			}
			continue
		}
		updates = append(updates, Update{Section: name, Raw: body})
	}
	if err := v.Err(); err != nil {
		return Result{}, err
	}
	return s.Apply(ctx, userID, updates, SourceProfile, true)
}

// MarkOnboardingComplete stamps onboarding_completed_at (idempotent).
func (s Service) MarkOnboardingComplete(ctx context.Context, q *db.Queries, userID uuid.UUID) error {
	return q.SetProfileOnboardingCompleted(ctx, userID)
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
