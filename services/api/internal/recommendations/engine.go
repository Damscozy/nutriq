// Package recommendations suggests catalogue foods for one user (Phase 11). It is deterministic and explainable:
// safety filters run first (allergies and dietary restrictions through internal/eligibility, explicit dislikes,
// recent "not interested" and "unavailable locally" feedback), then a transparent score ranks what is left, and every
// point of that score comes with a reason the user can read. Nothing here calls an AI model.
// See docs/recommendation-engine.md.
package recommendations

import (
	"math"
	"slices"
	"sort"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
)

var Signals = []string{"like", "dislike", "not_interested", "too_expensive", "too_difficult", "incorrect_portion",
	"unavailable_locally", "eaten_recently", "preferred_alternative"}

var Slots = []string{"breakfast", "lunch", "dinner", "snack"}

// slotRoles maps a meal slot to the catalogue meal roles that fit it.
var slotRoles = map[string][]string{
	"breakfast": {"breakfast"},
	"lunch":     {"base", "protein", "soup", "side"},
	"dinner":    {"base", "protein", "soup", "side"},
	"snack":     {"snack"},
}

// How long feedback keeps acting.
const (
	notInterestedFor = 30 * 24 * time.Hour
	unavailableFor   = 90 * 24 * time.Hour
	eatenRecentlyFor = 14 * 24 * time.Hour
	signalMemory     = 180 * 24 * time.Hour
)

// Weights, kept in one place so docs/recommendation-engine.md can list them.
const (
	wFavourite      = 3.0
	wLiked          = 2.0
	wPreferredAlt   = 1.5
	wInferredMax    = 2.0
	wLocal          = 1.0
	wVerified       = 0.5
	wTooExpensive   = -2.0
	wTooDifficult   = -1.0
	wEatenRecently  = -1.5
	wEatenInPlan    = -1.0
	wWrongPortion   = -0.5
	confirmedFactor = 2.0
)

type Reason struct {
	Code   string  `json:"code"`
	Text   string  `json:"text"`
	Weight float64 `json:"weight"`
}

type Input struct {
	Now         time.Time
	Slot        string
	Country     string
	Foods       []db.Food
	Eligibility map[uuid.UUID]foods.Eligibility
	Disliked    []uuid.UUID
	Favourites  []uuid.UUID
	Feedback    []db.RecommendationFeedback
	Inferred    []db.InferredPreference
	EatenRecent []uuid.UUID // completed in a plan in the last 3 days
}

type Scored struct {
	Food    db.Food
	Score   float64
	Reasons []Reason
}

type Filtered struct {
	Safety   int `json:"safety"`
	Disliked int `json:"disliked"`
	Feedback int `json:"feedback"`
}

func inferredFor(prefs []db.InferredPreference, dimension, key string) (float64, string) {
	for _, p := range prefs {
		if p.Dimension == dimension && p.Key == key && p.Status != "rejected" {
			s := p.Score
			if p.Status == "confirmed" {
				s *= confirmedFactor
			}
			return math.Max(-wInferredMax, math.Min(wInferredMax, s/2)), p.Status
		}
	}
	return 0, ""
}

// Rank applies the filters and the score. It is pure so it can be tested without a database.
func Rank(in Input) ([]Scored, Filtered) {
	var filtered Filtered
	roles := slotRoles[in.Slot]
	latest := map[uuid.UUID]map[string]time.Time{}
	altBoost := map[uuid.UUID]bool{}
	for _, f := range in.Feedback {
		if latest[f.FoodID] == nil {
			latest[f.FoodID] = map[string]time.Time{}
		}
		if t, ok := latest[f.FoodID][f.Signal]; !ok || f.CreatedAt.After(t) {
			latest[f.FoodID][f.Signal] = f.CreatedAt
		}
		if f.Signal == "preferred_alternative" && f.AlternativeFoodID != nil {
			altBoost[*f.AlternativeFoodID] = true
		}
	}
	within := func(id uuid.UUID, signal string, d time.Duration) bool {
		t, ok := latest[id][signal]
		return ok && in.Now.Sub(t) <= d
	}
	out := []Scored{}
	for _, f := range in.Foods {
		if len(roles) > 0 && !slices.ContainsFunc(f.MealRoles, func(r string) bool { return slices.Contains(roles, r) }) {
			continue
		}
		if f.VerificationStatus == "rejected" || f.VerificationStatus == "incomplete" {
			continue
		}
		// Safety first: only foods the eligibility rules call eligible. requires_review and insufficient_data are
		// left out of suggestions; the user can still open them in the catalogue and read why.
		if e, ok := in.Eligibility[f.ID]; !ok || e.Status != "eligible" {
			filtered.Safety++
			continue
		}
		if slices.Contains(in.Disliked, f.ID) || within(f.ID, "dislike", signalMemory) {
			filtered.Disliked++
			continue
		}
		if within(f.ID, "not_interested", notInterestedFor) || within(f.ID, "unavailable_locally", unavailableFor) {
			filtered.Feedback++
			continue
		}
		s := Scored{Food: f, Reasons: []Reason{}}
		add := func(code, text string, w float64) {
			s.Score += w
			s.Reasons = append(s.Reasons, Reason{Code: code, Text: text, Weight: w})
		}
		if slices.Contains(in.Favourites, f.ID) {
			add("FAVOURITE", "You saved this as a favourite.", wFavourite)
		}
		if within(f.ID, "like", signalMemory) {
			add("LIKED", "You liked this suggestion before.", wLiked)
		}
		if altBoost[f.ID] {
			add("PREFERRED_ALTERNATIVE", "You chose this instead of another suggestion.", wPreferredAlt)
		}
		if w, st := inferredFor(in.Inferred, "category", f.RootCategory); w != 0 {
			text := "You often like foods in this group."
			if w < 0 {
				text = "You often pass on foods in this group."
			}
			if st == "confirmed" {
				text = "Matches a preference you confirmed."
			}
			add("INFERRED_CATEGORY", text, round(w))
		}
		if f.Cuisine != nil {
			if w, st := inferredFor(in.Inferred, "cuisine", *f.Cuisine); w != 0 {
				text := "You often like this cuisine."
				if w < 0 {
					text = "You often pass on this cuisine."
				}
				if st == "confirmed" {
					text = "Matches a cuisine preference you confirmed."
				}
				add("INFERRED_CUISINE", text, round(w))
			}
		}
		if f.CountryCode != nil && *f.CountryCode == in.Country {
			add("LOCAL", "A local food where you live.", wLocal)
		}
		if f.VerificationStatus == "verified" {
			add("VERIFIED_DATA", "Its nutrition values are verified.", wVerified)
		}
		if within(f.ID, "too_expensive", signalMemory) {
			add("TOO_EXPENSIVE", "You said this was too expensive.", wTooExpensive)
		}
		if within(f.ID, "too_difficult", signalMemory) {
			add("TOO_DIFFICULT", "You said this was hard to prepare.", wTooDifficult)
		}
		if within(f.ID, "incorrect_portion", signalMemory) {
			add("PORTION_REPORTED", "You reported its portion as wrong; we're checking it.", wWrongPortion)
		}
		if within(f.ID, "eaten_recently", eatenRecentlyFor) {
			add("EATEN_RECENTLY", "You said you had this recently.", wEatenRecently)
		} else if slices.Contains(in.EatenRecent, f.ID) {
			add("IN_RECENT_MEALS", "It was in your meals in the last 3 days.", wEatenInPlan)
		}
		s.Score = round(s.Score)
		out = append(out, s)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Score != out[j].Score {
			return out[i].Score > out[j].Score
		}
		return out[i].Food.Name < out[j].Food.Name
	})
	return out, filtered
}

func round(v float64) float64 { return math.Round(v*100) / 100 }

// inference returns how a signal moves taste preferences for the food's group and cuisine. Practical signals
// (price, difficulty, portion, availability, recency) say nothing about taste and change nothing.
func inference(signal string) float64 {
	switch signal {
	case "like":
		return 1
	case "dislike":
		return -1
	case "not_interested":
		return -0.5
	case "preferred_alternative":
		return -0.5 // for the original; the alternative gets +1
	}
	return 0
}
