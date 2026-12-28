package recommendations

import (
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
)

func food(name, cat string, roles ...string) db.Food {
	ng := "NG"
	return db.Food{ID: uuid.New(), Name: name, RootCategory: cat, MealRoles: roles, VerificationStatus: "verified", CountryCode: &ng}
}

func TestRankFiltersAndExplains(t *testing.T) {
	now := time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)
	jollof := food("Jollof rice", "grains", "base")
	moimoi := food("Moi moi", "legumes", "protein")
	peanut := food("Groundnut soup", "soups", "soup")
	akara := food("Akara", "legumes", "breakfast")
	egusi := food("Egusi soup", "soups", "soup")
	stew := food("Chicken stew", "meat", "protein")
	el := map[uuid.UUID]foods.Eligibility{}
	for _, f := range []db.Food{jollof, moimoi, akara, egusi, stew} {
		el[f.ID] = foods.Eligibility{Status: "eligible"}
	}
	el[peanut.ID] = foods.Eligibility{Status: "excluded"}

	in := Input{
		Now: now, Slot: "lunch", Country: "NG",
		Foods:       []db.Food{jollof, moimoi, peanut, akara, egusi, stew},
		Eligibility: el,
		Favourites:  []uuid.UUID{moimoi.ID},
		Disliked:    []uuid.UUID{stew.ID},
		Feedback: []db.RecommendationFeedback{
			{FoodID: egusi.ID, Signal: "not_interested", CreatedAt: now.Add(-24 * time.Hour)},
			{FoodID: jollof.ID, Signal: "too_expensive", CreatedAt: now.Add(-time.Hour)},
		},
		Inferred: []db.InferredPreference{{Dimension: "category", Key: "legumes", Score: 2, Status: "inferred"}},
	}
	out, f := Rank(in)
	if f.Safety != 1 || f.Disliked != 1 || f.Feedback != 1 {
		t.Fatalf("filtered: %+v", f)
	}
	if len(out) != 2 || out[0].Food.Name != "Moi moi" || out[1].Food.Name != "Jollof rice" {
		t.Fatalf("order: %+v", out)
	}
	codes := map[string]bool{}
	sum := 0.0
	for _, r := range out[0].Reasons {
		codes[r.Code] = true
		sum += r.Weight
	}
	if !codes["FAVOURITE"] || !codes["INFERRED_CATEGORY"] || !codes["LOCAL"] || sum != out[0].Score {
		t.Fatalf("reasons must explain the whole score: %+v", out[0])
	}
	// Breakfast slot only returns breakfast foods; akara is not filtered by the lunch dislike rules.
	in.Slot = "breakfast"
	out, _ = Rank(in)
	if len(out) != 1 || out[0].Food.Name != "Akara" {
		t.Fatalf("breakfast: %+v", out)
	}
	// Not interested expires after 30 days; rejected inferences are ignored.
	in.Slot = "lunch"
	in.Now = now.Add(31 * 24 * time.Hour)
	in.Inferred[0].Status = "rejected"
	out, _ = Rank(in)
	names := []string{}
	for _, s := range out {
		names = append(names, s.Food.Name)
		for _, r := range s.Reasons {
			if r.Code == "INFERRED_CATEGORY" {
				t.Fatal("rejected inference used")
			}
		}
	}
	if len(out) != 3 {
		t.Fatalf("after expiry: %v", names)
	}
}

func TestRequiresReviewAndInsufficientAreNeverSuggested(t *testing.T) {
	a, b := food("A", "x", "snack"), food("B", "x", "snack")
	out, f := Rank(Input{Now: time.Now(), Slot: "snack", Foods: []db.Food{a, b},
		Eligibility: map[uuid.UUID]foods.Eligibility{a.ID: {Status: "requires_review"}, b.ID: {Status: "insufficient_data"}}})
	if len(out) != 0 || f.Safety != 2 {
		t.Fatalf("got %d suggestions, %+v", len(out), f)
	}
}
