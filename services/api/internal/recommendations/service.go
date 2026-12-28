package recommendations

import (
	"context"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/eligibility"
	"github.com/nutriq/backend/internal/httpx"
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

type Suggestion struct {
	FoodID             uuid.UUID `json:"food_id"`
	Name               string    `json:"name"`
	Category           string    `json:"category"`
	Cuisine            *string   `json:"cuisine"`
	ImageURL           *string   `json:"image_url"`
	ServingDescription string    `json:"serving_description"`
	VerificationStatus string    `json:"verification_status"`
	Score              float64   `json:"score"`
	Reasons            []Reason  `json:"reasons"`
}

type Result struct {
	Slot        string       `json:"slot"`
	Suggestions []Suggestion `json:"suggestions"`
	// Filtered counts foods left out and why (no food names: nothing to leak about allergies).
	Filtered Filtered `json:"filtered"`
}

// Foods ranks eligible catalogue foods for a meal slot.
func (s Service) Foods(ctx context.Context, uid uuid.UUID, slot string, limit int) (Result, error) {
	v := httpx.NewValidator()
	v.Check(slot == "" || slices.Contains(Slots, slot), "slot", "must be breakfast, lunch, dinner or snack")
	if limit == 0 {
		limit = 10
	}
	v.Check(limit >= 1 && limit <= 50, "limit", "must be 1 to 50")
	if err := v.Err(); err != nil {
		return Result{}, err
	}
	now := s.now().UTC()
	in := Input{Now: now, Slot: slot, Country: "NG"}
	var profile db.Profile
	var prefs db.Preference
	var hasProfile, hasPrefs bool
	err := database.Together(s.Q,
		database.IntoFound(&profile, &hasProfile, func() (db.Profile, error) { return s.Q.GetProfile(ctx, uid) }),
		database.Into(&in.Foods, func() ([]db.Food, error) { return s.Q.ListAllFoods(ctx) }),
		database.IntoFound(&prefs, &hasPrefs, func() (db.Preference, error) { return s.Q.GetPreferences(ctx, uid) }),
		database.Into(&in.Favourites, func() ([]uuid.UUID, error) { return s.Q.ListFavouriteFoodIDs(ctx, uid) }),
		database.Into(&in.Feedback, func() ([]db.RecommendationFeedback, error) {
			return s.Q.ListRecommendationFeedback(ctx, db.ListRecommendationFeedbackParams{UserID: uid, CreatedAt: now.Add(-signalMemory)})
		}),
		database.Into(&in.Inferred, func() ([]db.InferredPreference, error) { return s.Q.ListInferredPreferences(ctx, uid) }),
		database.Into(&in.EatenRecent, func() ([]uuid.UUID, error) {
			return s.Q.RecentlyEatenFoodIDs(ctx, db.RecentlyEatenFoodIDsParams{UserID: uid, Date: now.AddDate(0, 0, -3)})
		}))
	if err != nil {
		return Result{}, err
	}
	if hasProfile {
		in.Country = profile.CountryCode
	}
	in.Disliked = prefs.DislikedFoodIds
	if in.Eligibility, err = (eligibility.Checker{Q: s.Q}).Check(ctx, uid, in.Foods); err != nil {
		return Result{}, err
	}
	ranked, filtered := Rank(in)
	out := Result{Slot: slot, Suggestions: []Suggestion{}, Filtered: filtered}
	for _, r := range ranked {
		if len(out.Suggestions) == limit {
			break
		}
		f := r.Food
		out.Suggestions = append(out.Suggestions, Suggestion{FoodID: f.ID, Name: f.Name, Category: f.Category, Cuisine: f.Cuisine,
			ImageURL: f.ImageUrl, ServingDescription: f.ServingDescription, VerificationStatus: f.VerificationStatus, Score: r.Score,
			Reasons: r.Reasons})
	}
	return out, nil
}

type FeedbackInput struct {
	FoodID            uuid.UUID  `json:"food_id"`
	Signal            string     `json:"signal"`
	AlternativeFoodID *uuid.UUID `json:"alternative_food_id"`
	Slot              *string    `json:"slot"`
}

type FeedbackItem struct {
	ID                uuid.UUID  `json:"id"`
	FoodID            uuid.UUID  `json:"food_id"`
	Signal            string     `json:"signal"`
	AlternativeFoodID *uuid.UUID `json:"alternative_food_id"`
	Slot              *string    `json:"slot"`
	CreatedAt         time.Time  `json:"created_at"`
}

func itemFromRow(f db.RecommendationFeedback) FeedbackItem {
	return FeedbackItem{ID: f.ID, FoodID: f.FoodID, Signal: f.Signal, AlternativeFoodID: f.AlternativeFoodID, Slot: f.Slot, CreatedAt: f.CreatedAt.UTC()}
}

// RecordFeedback stores a signal and updates inferred taste preferences in the same transaction. A "dislike" here
// does not edit the user's explicit disliked-foods list; that list stays under the user's direct control.
func (s Service) RecordFeedback(ctx context.Context, uid uuid.UUID, in FeedbackInput) (FeedbackItem, error) {
	v := httpx.NewValidator()
	v.Check(in.FoodID != uuid.Nil, "food_id", "is required")
	v.Check(slices.Contains(Signals, in.Signal), "signal", "is not a known signal")
	v.Check((in.Signal == "preferred_alternative") == (in.AlternativeFoodID != nil), "alternative_food_id", "is required only for preferred_alternative")
	v.Check(in.AlternativeFoodID == nil || *in.AlternativeFoodID != in.FoodID, "alternative_food_id", "must be a different food")
	v.Check(in.Slot == nil || slices.Contains(Slots, *in.Slot), "slot", "must be breakfast, lunch, dinner or snack")
	if err := v.Err(); err != nil {
		return FeedbackItem{}, err
	}
	ids := []uuid.UUID{in.FoodID}
	if in.AlternativeFoodID != nil {
		ids = append(ids, *in.AlternativeFoodID)
	}
	fs, err := s.Q.GetFoodsByIDs(ctx, ids)
	if err != nil {
		return FeedbackItem{}, err
	}
	byID := map[uuid.UUID]db.Food{}
	for _, f := range fs {
		byID[f.ID] = f
	}
	if _, ok := byID[in.FoodID]; !ok {
		return FeedbackItem{}, httpx.Validation(map[string]string{"food_id": "is not a food in the catalogue"})
	}
	if in.AlternativeFoodID != nil {
		if _, ok := byID[*in.AlternativeFoodID]; !ok {
			return FeedbackItem{}, httpx.Validation(map[string]string{"alternative_food_id": "is not a food in the catalogue"})
		}
	}
	var out FeedbackItem
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		row, err := q.InsertRecommendationFeedback(ctx, db.InsertRecommendationFeedbackParams{UserID: uid, FoodID: in.FoodID,
			Signal: in.Signal, AlternativeFoodID: in.AlternativeFoodID, Slot: in.Slot})
		if err != nil {
			return err
		}
		out = itemFromRow(row)
		adjust := func(f db.Food, delta float64) error {
			if delta == 0 {
				return nil
			}
			if err := q.AdjustInferredPreference(ctx, db.AdjustInferredPreferenceParams{UserID: uid, Dimension: "category", Key: f.RootCategory, Score: delta}); err != nil {
				return err
			}
			if f.Cuisine != nil && *f.Cuisine != "" {
				return q.AdjustInferredPreference(ctx, db.AdjustInferredPreferenceParams{UserID: uid, Dimension: "cuisine", Key: *f.Cuisine, Score: delta})
			}
			return nil
		}
		if err := adjust(byID[in.FoodID], inference(in.Signal)); err != nil {
			return err
		}
		if in.AlternativeFoodID != nil {
			return adjust(byID[*in.AlternativeFoodID], 1)
		}
		return nil
	})
	return out, err
}

func (s Service) ListFeedback(ctx context.Context, uid uuid.UUID) ([]FeedbackItem, error) {
	rows, err := s.Q.ListRecommendationFeedback(ctx, db.ListRecommendationFeedbackParams{UserID: uid, CreatedAt: s.now().Add(-signalMemory)})
	out := make([]FeedbackItem, 0, len(rows))
	for _, r := range rows {
		out = append(out, itemFromRow(r))
	}
	return out, err
}

func (s Service) DeleteFeedback(ctx context.Context, uid, id uuid.UUID) error {
	n, err := s.Q.DeleteRecommendationFeedback(ctx, db.DeleteRecommendationFeedbackParams{ID: id, UserID: uid})
	if err == nil && n == 0 {
		return httpx.ErrNotFound
	}
	return err
}

type Preference struct {
	Dimension     string    `json:"dimension"`
	Key           string    `json:"key"`
	Label         string    `json:"label"`
	Score         float64   `json:"score"`
	Direction     string    `json:"direction"`
	EvidenceCount int32     `json:"evidence_count"`
	Status        string    `json:"status"`
	UpdatedAt     time.Time `json:"updated_at"`
}

// Preferences lists what the engine has inferred, so the user can check it.
func (s Service) Preferences(ctx context.Context, uid uuid.UUID) ([]Preference, error) {
	rows, err := s.Q.ListInferredPreferences(ctx, uid)
	if err != nil {
		return nil, err
	}
	names := map[string]string{}
	if cats, err := s.Q.ListCategoryNames(ctx); err == nil {
		for _, c := range cats {
			names[c.Slug] = c.Name
		}
	}
	out := make([]Preference, 0, len(rows))
	for _, r := range rows {
		if r.Score == 0 && r.Status == "inferred" {
			continue
		}
		label := r.Key
		if r.Dimension == "category" && names[r.Key] != "" {
			label = names[r.Key]
		}
		dir := "likes"
		if r.Score < 0 {
			dir = "dislikes"
		}
		out = append(out, Preference{Dimension: r.Dimension, Key: r.Key, Label: label, Score: r.Score, Direction: dir,
			EvidenceCount: r.EvidenceCount, Status: r.Status, UpdatedAt: r.UpdatedAt.UTC()})
	}
	return out, nil
}

func (s Service) SetPreferenceStatus(ctx context.Context, uid uuid.UUID, dimension, key, status string) error {
	v := httpx.NewValidator()
	v.Check(dimension == "category" || dimension == "cuisine", "dimension", "must be category or cuisine")
	v.Check(slices.Contains([]string{"inferred", "confirmed", "rejected"}, status), "status", "must be inferred, confirmed or rejected")
	if err := v.Err(); err != nil {
		return err
	}
	_, err := s.Q.SetInferredPreferenceStatus(ctx, db.SetInferredPreferenceStatusParams{UserID: uid, Dimension: dimension, Key: key, Status: status})
	if database.IsNotFound(err) {
		return httpx.ErrNotFound
	}
	return err
}

// Reset deletes inferred preferences and, if asked, all recommendation feedback.
func (s Service) Reset(ctx context.Context, uid uuid.UUID, includeFeedback bool) error {
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		if err := q.DeleteInferredPreferences(ctx, uid); err != nil {
			return err
		}
		if includeFeedback {
			return q.DeleteAllRecommendationFeedback(ctx, uid)
		}
		return nil
	})
}
