// Package mealplans owns meal plan generation (rule-based engine), nutrition validation, plan review/activation,
// meal instances (complete/skip/substitute), the meal schedule and the home dashboard.
package mealplans

import (
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"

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
}

type term struct {
	Text   string
	Reason string // allergy | intolerance | exclusion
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

// NewRestrictions builds restrictions from the profile diet and the stored preferences.
func NewRestrictions(diet *string, p db.Preference) Restrictions {
	r := Restrictions{Disliked: map[uuid.UUID]bool{}, Favourites: map[uuid.UUID]bool{}}
	if diet != nil {
		switch *diet {
		case "vegan", "vegetarian", "pescatarian", "flexitarian":
			r.Diet = *diet
			r.DietLabel = *diet
		}
	}
	add := func(tokens []string, reason string) {
		for _, t := range tokens {
			t = strings.ToLower(strings.TrimSpace(t))
			if t == "" {
				continue
			}
			for _, code := range allergenAliases[t] {
				if !slices.Contains(r.Allergens, code) {
					r.Allergens = append(r.Allergens, code)
				}
			}
			r.Terms = append(r.Terms, term{Text: strings.ReplaceAll(t, "_", " "), Reason: reason})
		}
	}
	add(p.Allergies, "allergy")
	add(p.Intolerances, "intolerance")
	add(p.ExcludedIngredients, "exclusion")
	for _, id := range p.DislikedFoodIds {
		r.Disliked[id] = true
	}
	for _, id := range p.FavouriteFoodIds {
		r.Favourites[id] = true
	}
	r.HasAnyHard = r.Diet != "" || len(r.Allergens) > 0 || len(r.Terms) > 0
	return r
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
	if len(r.Terms) == 0 {
		return ""
	}
	haystack := " " + normalise(strings.Join(append(append([]string{f.Name, f.Slug}, f.LocalNames...), f.Ingredients...), " | ")) + " "
	for _, t := range r.Terms {
		for _, v := range variants(t.Text) {
			if strings.Contains(haystack, " "+v+" ") || strings.Contains(haystack, " "+v+"s ") || strings.Contains(haystack, " "+v+"es ") {
				return fmt.Sprintf("%s contains %q (your %s)", f.Name, t.Text, t.Reason)
			}
		}
	}
	return ""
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
