// Package mealplans owns meal plan generation (rule-based engine), nutrition validation, plan review/activation,
// meal instances (complete/skip/substitute), the meal schedule and the home dashboard.
package mealplans

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
)

// Restrictions are the user's hard (safety) rules plus soft dislikes. Hard rules are never relaxed by the engine,
// the substitution finder or the validator.
type Restrictions struct {
	Diet       string   // "" means no diet restriction (unset, omnivore or other)
	Allergens  []string // canonical allergen codes (matched against foods.allergens)
	Terms      []term   // free-text allergy/intolerance/exclusion tokens (matched against names and ingredients)
	Disliked   map[uuid.UUID]bool
	Favourites map[uuid.UUID]bool
	DietLabel  string
	HasAnyHard bool
	// AllergyStatus is unknown until the user answers; unknown is never treated as allergy-free.
	AllergyStatus string
	// Unenforced lists stored restrictions the engine cannot check automatically (low_sodium, other).
	Unenforced []string
	// Dietary is the raw list of the user's dietary restriction codes.
	Dietary []string
	// SevereAllergens are allergen codes from allergies recorded as severe.
	SevereAllergens []string
}

type term struct {
	Text   string
	Reason string // allergy | intolerance | exclusion | halal restriction
}

// allergenAliases maps common free-text words to canonical allergen codes so "dairy" or "nuts" is enforced
// against the catalogue's structured allergen data as well as by text.
var allergenAliases = map[string][]string{
	"peanut": {"peanut"}, "peanuts": {"peanut"}, "groundnut": {"peanut"}, "groundnuts": {"peanut"},
	"nut": {"peanut", "tree_nut"}, "nuts": {"peanut", "tree_nut"}, "tree_nut": {"tree_nut"}, "tree nuts": {"tree_nut"},
	"egg": {"egg"}, "eggs": {"egg"},
	"milk": {"milk"}, "dairy": {"milk"}, "lactose": {"milk"},
	"fish": {"fish"}, "shellfish": {"shellfish"}, "seafood": {"fish", "shellfish"}, "crayfish": {"shellfish"},
	"prawn": {"shellfish"}, "prawns": {"shellfish"}, "shrimp": {"shellfish"},
	"soy": {"soy"}, "soya": {"soy"},
	"wheat_gluten": {"wheat_gluten"}, "gluten": {"wheat_gluten"}, "wheat": {"wheat_gluten"},
	"sesame": {"sesame"},
}

// AllergySource is one structured allergy (user_allergies).
type AllergySource struct {
	Allergen   string
	CustomName *string
	Severity   string
}

// Source is everything the backend knows about a user's restrictions. It is loaded from backend tables, never
// from an AI prompt, so allergy exclusions are enforced in code.
type Source struct {
	Dietary       []string // user_dietary_restrictions codes
	Allergies     []AllergySource
	AllergyStatus string // unknown | none_known | has_allergies
	Prefs         db.Preference
	Favourites    []uuid.UUID // user_favourite_foods
}

// halalTerms are ingredient words excluded for a halal restriction.
var halalTerms = []string{"pork", "bacon", "ham", "lard", "gelatin", "alcohol", "wine", "beer", "rum"}

// structuredAllergen maps user_allergies codes to the catalogue's foods.allergens codes.
var structuredAllergen = map[string]string{"peanut": "peanut", "tree_nut": "tree_nut", "milk": "milk", "egg": "egg",
	"fish": "fish", "shellfish": "shellfish", "soy": "soy", "wheat": "wheat_gluten"}

// NewRestrictions builds the hard rules (allergies, dietary restrictions, intolerances, exclusions) and the soft
// dislikes. Allergies and dietary restrictions stay separate inputs; both are enforced.
func NewRestrictions(src Source) Restrictions {
	r := Restrictions{Disliked: map[uuid.UUID]bool{}, Favourites: map[uuid.UUID]bool{}, AllergyStatus: src.AllergyStatus,
		Dietary: slices.Clone(src.Dietary)}
	if r.AllergyStatus == "" {
		r.AllergyStatus = "unknown"
	}
	addAllergen := func(code string) {
		if !slices.Contains(r.Allergens, code) {
			r.Allergens = append(r.Allergens, code)
		}
	}
	addTerm := func(t, reason string) {
		t = strings.ToLower(strings.TrimSpace(t))
		if t == "" {
			return
		}
		for _, code := range allergenAliases[t] {
			addAllergen(code)
		}
		r.Terms = append(r.Terms, term{Text: strings.ReplaceAll(t, "_", " "), Reason: reason})
	}
	for _, d := range []string{"vegan", "vegetarian", "pescatarian"} { // strictest wins
		if slices.Contains(src.Dietary, d) {
			r.Diet, r.DietLabel = d, d
			break
		}
	}
	for _, d := range src.Dietary {
		switch d {
		case "halal":
			for _, t := range halalTerms {
				r.Terms = append(r.Terms, term{Text: t, Reason: "halal restriction"})
			}
		case "gluten_free":
			addAllergen("wheat_gluten")
		case "dairy_free":
			addAllergen("milk")
		case "low_sodium", "other":
			// The plan engine does not filter on these; the food eligibility service flags high or unknown sodium
			// for review, and "other" is free text that cannot be checked automatically.
			r.Unenforced = append(r.Unenforced, d)
		}
	}
	for _, a := range src.Allergies {
		if code, ok := structuredAllergen[a.Allergen]; ok {
			addAllergen(code)
			if a.Severity == "severe" && !slices.Contains(r.SevereAllergens, code) {
				r.SevereAllergens = append(r.SevereAllergens, code)
			}
			r.Terms = append(r.Terms, term{Text: strings.ReplaceAll(a.Allergen, "_", " "), Reason: "allergy"})
		} else if a.CustomName != nil {
			addTerm(*a.CustomName, "allergy")
		}
	}
	for _, t := range src.Prefs.Intolerances {
		addTerm(t, "intolerance")
	}
	for _, t := range src.Prefs.ExcludedIngredients {
		addTerm(t, "exclusion")
	}
	for _, id := range src.Prefs.DislikedFoodIds {
		r.Disliked[id] = true
	}
	for _, id := range src.Favourites {
		r.Favourites[id] = true
	}
	r.HasAnyHard = r.Diet != "" || len(r.Allergens) > 0 || len(r.Terms) > 0
	return r
}

// LoadRestrictions reads a user's restrictions from the backend tables.
func LoadRestrictions(ctx context.Context, q *db.Queries, userID uuid.UUID) (Restrictions, error) {
	src := Source{AllergyStatus: "unknown"}
	var profile db.Profile
	var hasProfile, hasPrefs bool
	var dietary []db.UserDietaryRestriction
	var allergies []db.UserAllergy
	err := database.Together(q,
		database.IntoFound(&profile, &hasProfile, func() (db.Profile, error) { return q.GetProfile(ctx, userID) }),
		database.Into(&dietary, func() ([]db.UserDietaryRestriction, error) { return q.ListDietaryRestrictions(ctx, userID) }),
		database.Into(&allergies, func() ([]db.UserAllergy, error) { return q.ListAllergies(ctx, userID) }),
		database.IntoFound(&src.Prefs, &hasPrefs, func() (db.Preference, error) { return q.GetPreferences(ctx, userID) }),
		database.Into(&src.Favourites, func() ([]uuid.UUID, error) { return q.ListFavouriteFoodIDs(ctx, userID) }))
	if err != nil {
		return Restrictions{}, err
	}
	if hasProfile {
		src.AllergyStatus = profile.AllergyStatus
	}
	for _, x := range dietary {
		src.Dietary = append(src.Dietary, x.Restriction)
	}
	for _, a := range allergies {
		src.Allergies = append(src.Allergies, AllergySource{Allergen: a.Allergen, CustomName: a.CustomName, Severity: a.Severity})
	}
	return NewRestrictions(src), nil
}

// Violation explains why a food breaks a hard restriction; empty when the food is allowed.
func (r Restrictions) Violation(f db.Food) string {
	if r.Diet != "" && !slices.Contains(f.DietTags, r.Diet) {
		return fmt.Sprintf("%s is not suitable for a %s diet", f.Name, r.Diet)
	}
	for _, a := range r.Allergens {
		if slices.Contains(f.Allergens, a) {
			return fmt.Sprintf("%s contains %s", f.Name, strings.ReplaceAll(a, "_", "/"))
		}
	}
	// Missing allergen information is never treated as safe for someone who must avoid allergens.
	if len(r.Allergens) > 0 && f.AllergenStatus == "incomplete" {
		return fmt.Sprintf("%s has incomplete allergen information", f.Name)
	}
	if text, reason, ok := r.TermMatch(f); ok {
		return fmt.Sprintf("%s contains %q (your %s)", f.Name, text, reason)
	}
	return ""
}

// TermMatch finds the first free-text allergy, intolerance, exclusion or halal term in a food's names or ingredients.
func (r Restrictions) TermMatch(f db.Food) (text, reason string, ok bool) {
	if len(r.Terms) == 0 {
		return "", "", false
	}
	haystack := " " + normalise(strings.Join(append(append([]string{f.Name, f.Slug}, f.LocalNames...), f.Ingredients...), " | ")) + " "
	for _, t := range r.Terms {
		for _, v := range variants(t.Text) {
			if strings.Contains(haystack, " "+v+" ") || strings.Contains(haystack, " "+v+"s ") || strings.Contains(haystack, " "+v+"es ") {
				return t.Text, t.Reason, true
			}
		}
	}
	return "", "", false
}

// Allowed reports whether a food can be offered: no hard violation and not disliked.
func (r Restrictions) Allowed(f db.Food) bool {
	return r.Violation(f) == "" && !r.Disliked[f.ID]
}

// normalise lowercases and turns punctuation into spaces so matching works on whole words.
func normalise(s string) string {
	b := make([]rune, 0, len(s))
	for _, c := range strings.ToLower(s) {
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c > 127 {
			b = append(b, c)
		} else {
			b = append(b, ' ')
		}
	}
	return strings.Join(strings.Fields(string(b)), " ")
}

// variants returns the term and its singular form, so "beans" also matches "bean".
func variants(t string) []string {
	t = normalise(t)
	out := []string{t}
	if strings.HasSuffix(t, "es") && len(t) > 4 {
		out = append(out, strings.TrimSuffix(t, "es"))
	}
	if strings.HasSuffix(t, "s") && len(t) > 3 {
		out = append(out, strings.TrimSuffix(t, "s"))
	}
	return out
}
