package mealplans

import (
	"context"
	"math"
	"net/http"
	"slices"
	"sort"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
)

const maxRangeDays = 62

func (s Service) mealsDTO(ctx context.Context, q *db.Queries, userID uuid.UUID, rows []db.Meal) ([]Meal, error) {
	items := map[uuid.UUID][]db.MealItem{}
	fs := map[uuid.UUID]db.Food{}
	var cur string
	err := database.Together(q,
		func() error { return loadItems(ctx, q, rows, items, fs) },
		func() error { cur = s.currency(ctx, q, userID); return nil })
	if err != nil {
		return nil, err
	}
	out := make([]Meal, len(rows))
	for i, m := range rows {
		out[i] = BuildMeal(m, items[m.ID], fs, cur)
	}
	return out, nil
}

// MealsByRows converts stored meals (already scoped to the user) into the contract shape.
func (s Service) MealsByRows(ctx context.Context, userID uuid.UUID, rows []db.Meal) ([]Meal, error) {
	return s.mealsDTO(ctx, s.Q, userID, rows)
}

// MealsInRange returns meals of the active plan between two dates (inclusive).
func (s Service) MealsInRange(ctx context.Context, userID uuid.UUID, from, to time.Time) ([]Meal, error) {
	if to.Before(from) || to.Sub(from) > (maxRangeDays-1)*24*time.Hour {
		return nil, httpx.Validation(map[string]string{"to": "must be on or after from, at most 62 days later"})
	}
	rows, err := s.Q.ListMealsInRange(ctx, db.ListMealsInRangeParams{UserID: userID, FromDate: from, ToDate: to})
	if err != nil {
		return nil, err
	}
	return s.mealsDTO(ctx, s.Q, userID, rows)
}

func (s Service) Meal(ctx context.Context, userID, mealID uuid.UUID) (Meal, error) {
	m, err := s.Q.GetMeal(ctx, db.GetMealParams{ID: mealID, UserID: userID})
	if err != nil {
		return Meal{}, notFound(err)
	}
	return s.mealDTO(ctx, s.Q, userID, m)
}

type MealPatch struct {
	ScheduledTime *string `json:"scheduled_time"`
	IsFavourite   *bool   `json:"is_favourite"`
}

func (s Service) PatchMeal(ctx context.Context, userID, mealID uuid.UUID, p MealPatch) (Meal, error) {
	if p.ScheduledTime == nil && p.IsFavourite == nil {
		return Meal{}, httpx.Validation(map[string]string{"body": "provide scheduled_time or is_favourite"})
	}
	if p.ScheduledTime != nil && !httpx.IsClock(*p.ScheduledTime) {
		return Meal{}, httpx.Validation(map[string]string{"scheduled_time": "must be HH:MM"})
	}
	var row db.Meal
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		var err error
		row, err = q.GetMealForUpdate(ctx, db.GetMealForUpdateParams{ID: mealID, UserID: userID})
		if err != nil {
			return notFound(err)
		}
		if p.ScheduledTime != nil {
			if row, err = q.SetMealTime(ctx, db.SetMealTimeParams{ID: mealID, UserID: userID, ScheduledTime: *p.ScheduledTime}); err != nil {
				return err
			}
		}
		if p.IsFavourite != nil {
			row, err = q.SetMealFavourite(ctx, db.SetMealFavouriteParams{ID: mealID, UserID: userID, IsFavourite: *p.IsFavourite})
		}
		return err
	})
	if err != nil {
		return Meal{}, err
	}
	return s.mealDTO(ctx, s.Q, userID, row)
}

type ActionRequest struct {
	ClientID   uuid.UUID `json:"client_id"`
	OccurredAt time.Time `json:"occurred_at"`
}

var actionStatus = map[string]string{"complete": "completed", "skip": "skipped", "reset": "planned"}

// Act applies complete/skip/reset. It is idempotent by client_id and resolves offline conflicts with
// last-writer-wins on occurred_at (ADR-005): an older action is recorded but does not overwrite a newer one.
func (s Service) Act(ctx context.Context, userID, mealID uuid.UUID, action string, req ActionRequest) (Meal, error) {
	v := httpx.NewValidator()
	v.Check(req.ClientID != uuid.Nil, "client_id", "is required")
	v.Check(!req.OccurredAt.IsZero(), "occurred_at", "is required")
	v.Check(req.OccurredAt.Before(s.now().Add(5*time.Minute)), "occurred_at", "cannot be in the future")
	if err := v.Err(); err != nil {
		return Meal{}, err
	}
	var row db.Meal
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		var err error
		row, err = q.GetMealForUpdate(ctx, db.GetMealForUpdateParams{ID: mealID, UserID: userID})
		if err != nil {
			return notFound(err)
		}
		prev, err := q.GetMealAction(ctx, db.GetMealActionParams{UserID: userID, ClientID: req.ClientID})
		if err == nil {
			if prev.MealID != mealID || prev.Action != action {
				return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "This client_id was already used for a different action.")
			}
			return nil // replay: return the meal as it is now
		}
		if !database.IsNotFound(err) {
			return err
		}
		plan, err := q.GetMealPlan(ctx, db.GetMealPlanParams{ID: row.PlanID, UserID: userID})
		if err != nil {
			return err
		}
		if plan.Status != "active" && !(plan.Status == "needs_revalidation" && plan.PreviousStatus != nil && *plan.PreviousStatus == "active") {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Only meals in your active plan can be tracked.")
		}
		if err := q.CreateMealAction(ctx, db.CreateMealActionParams{UserID: userID, ClientID: req.ClientID, MealID: mealID,
			Action: action, OccurredAt: req.OccurredAt}); err != nil {
			return err
		}
		if row.StatusChangedAt != nil && req.OccurredAt.Before(*row.StatusChangedAt) {
			return nil // a newer change already won
		}
		at := req.OccurredAt.UTC()
		row, err = q.SetMealStatus(ctx, db.SetMealStatusParams{ID: mealID, UserID: userID, Status: actionStatus[action], StatusChangedAt: &at})
		return err
	})
	if err != nil {
		return Meal{}, err
	}
	return s.mealDTO(ctx, s.Q, userID, row)
}

func (s Service) Favourites(ctx context.Context, userID uuid.UUID) ([]Meal, error) {
	rows, err := s.Q.ListFavouriteMeals(ctx, userID)
	if err != nil {
		return nil, err
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].UpdatedAt.After(rows[j].UpdatedAt) })
	return s.mealsDTO(ctx, s.Q, userID, rows)
}

// ---------- Substitution ----------

type Substitute struct {
	Food          foods.Food       `json:"food"`
	Grams         float64          `json:"grams"`
	Macros        nutrition.Macros `json:"macros"`
	PriceEstimate *float64         `json:"price_estimate"`
	MatchBasis    string           `json:"match_basis"`
	Delta         nutrition.Macros `json:"delta"`
}

// SubstitutePortion sizes `sub` so it matches the original portion's calories or protein, clamped to 20–600 g.
func SubstitutePortion(orig db.Food, origGrams float64, sub db.Food, basis string) float64 {
	o := nutrition.ForGrams(foods.Per100Macros(orig), origGrams)
	var g float64
	if basis == "protein" && sub.Protein100g > 0 {
		g = o.ProteinG / (sub.Protein100g / 100)
	} else {
		g = o.Calories / density(sub)
	}
	return math.Max(minPortionG, math.Min(maxPortionG, math.Round(g/5)*5))
}

// matchBasis is "protein" when the item supplies at least 40 % of the meal's protein.
func matchBasis(item db.MealItem, items []db.MealItem, foodByID map[uuid.UUID]db.Food) string {
	var itemP, mealP float64
	for _, it := range items {
		p := foodByID[it.FoodID].Protein100g * it.Grams / 100
		mealP += p
		if it.ID == item.ID {
			itemP = p
		}
	}
	if mealP > 0 && itemP/mealP >= 0.4 {
		return "protein"
	}
	return "calories"
}

type subContext struct {
	meal  db.Meal
	item  db.MealItem
	items []db.MealItem
	foods map[uuid.UUID]db.Food
	uc    userContext
}

func (s Service) loadSubContext(ctx context.Context, q *db.Queries, userID, mealID, itemID uuid.UUID) (subContext, error) {
	sc := subContext{foods: map[uuid.UUID]db.Food{}}
	var err error
	sc.meal, err = q.GetMeal(ctx, db.GetMealParams{ID: mealID, UserID: userID})
	if err != nil {
		return sc, notFound(err)
	}
	sc.item, err = q.GetMealItem(ctx, db.GetMealItemParams{ID: itemID, MealID: mealID, UserID: userID})
	if err != nil {
		return sc, notFound(err)
	}
	m := map[uuid.UUID][]db.MealItem{}
	if err := loadItems(ctx, q, []db.Meal{sc.meal}, m, sc.foods); err != nil {
		return sc, err
	}
	sc.items = m[mealID]
	sc.uc, err = s.loadUser(ctx, q, userID, true)
	return sc, err
}

func (sc subContext) candidate(f db.Food) bool {
	orig := sc.foods[sc.item.FoodID]
	if f.ID == orig.ID || !sc.uc.R.Allowed(f) {
		return false
	}
	for _, it := range sc.items {
		if it.FoodID == f.ID {
			return false // already in the meal
		}
	}
	return slices.ContainsFunc(f.MealRoles, func(r string) bool { return slices.Contains(orig.MealRoles, r) })
}

func (sc subContext) build(f db.Food) Substitute {
	orig := sc.foods[sc.item.FoodID]
	basis := matchBasis(sc.item, sc.items, sc.foods)
	g := SubstitutePortion(orig, sc.item.Grams, f, basis)
	mac := nutrition.ForGrams(foods.Per100Macros(f), g)
	om := nutrition.ForGrams(foods.Per100Macros(orig), sc.item.Grams)
	var price *float64
	if f.PriceCurrency != nil && *f.PriceCurrency == sc.uc.Currency {
		price = foods.PriceFor(f, g)
	}
	return Substitute{Food: foods.ToFood(f, nil), Grams: g, Macros: mac.Rounded(), PriceEstimate: price, MatchBasis: basis, Delta: mac.Sub(om).Rounded()}
}

func (s Service) Substitutes(ctx context.Context, userID, mealID, itemID uuid.UUID, limit int) ([]Substitute, error) {
	if limit <= 0 || limit > 20 {
		limit = 8
	}
	sc, err := s.loadSubContext(ctx, s.Q, userID, mealID, itemID)
	if err != nil {
		return nil, err
	}
	orig := sc.foods[sc.item.FoodID]
	type scored struct {
		sub   Substitute
		score float64
	}
	var list []scored
	for _, f := range sc.uc.AllFoods {
		if !sc.candidate(f) {
			continue
		}
		sub := sc.build(f)
		om := nutrition.ForGrams(foods.Per100Macros(orig), sc.item.Grams)
		// Closest overall macro profile first; same category and favourites get a small bonus.
		score := math.Abs(sub.Delta.Calories)/math.Max(om.Calories, 1) + math.Abs(sub.Delta.ProteinG)/math.Max(om.ProteinG, 5)
		if f.RootCategory == orig.RootCategory {
			score -= 0.3
		}
		if sc.uc.R.Favourites[f.ID] {
			score -= 0.2
		}
		if sub.Grams == minPortionG || sub.Grams == maxPortionG {
			score += 0.5 // portion hit a bound, so the match is approximate
		}
		list = append(list, scored{sub, score})
	}
	sort.SliceStable(list, func(i, j int) bool { return list[i].score < list[j].score })
	out := []Substitute{}
	for i := 0; i < len(list) && i < limit; i++ {
		out = append(out, list[i].sub)
	}
	return out, nil
}

func (s Service) Substitute(ctx context.Context, userID, mealID, itemID, foodID uuid.UUID) (Meal, error) {
	var row db.Meal
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		sc, err := s.loadSubContext(ctx, q, userID, mealID, itemID)
		if err != nil {
			return err
		}
		if _, err := q.GetMealForUpdate(ctx, db.GetMealForUpdateParams{ID: mealID, UserID: userID}); err != nil {
			return notFound(err)
		}
		plan, err := q.GetMealPlanForUpdate(ctx, db.GetMealPlanForUpdateParams{ID: sc.meal.PlanID, UserID: userID})
		if err != nil {
			return err
		}
		if plan.Status == "archived" || sc.meal.Status != "planned" {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Only upcoming meals in a current plan can be changed.")
		}
		f, err := q.GetFood(ctx, foodID)
		if err != nil {
			if database.IsNotFound(err) {
				return httpx.Validation(map[string]string{"food_id": "is not a known food"})
			}
			return err
		}
		if msg := sc.uc.R.Violation(f); msg != "" {
			return httpx.Validation(map[string]string{"food_id": msg})
		}
		if !sc.candidate(f) {
			return httpx.Validation(map[string]string{"food_id": "is not a suitable substitute for this item"})
		}
		sub := sc.build(f)
		if err := q.UpdateMealItemFood(ctx, db.UpdateMealItemFoodParams{ID: itemID, FoodID: f.ID, Grams: sub.Grams,
			HouseholdMeasure: HouseholdMeasure(f, sub.Grams)}); err != nil {
			return err
		}
		// Keep the meal's name and description in step with its foods.
		var planned []PlannedItem
		for _, it := range sc.items {
			food, grams := sc.foods[it.FoodID], it.Grams
			if it.ID == itemID {
				food, grams = f, sub.Grams
			}
			planned = append(planned, PlannedItem{Food: food, Grams: grams})
		}
		if _, err := q.ReplaceMealContent(ctx, db.ReplaceMealContentParams{ID: mealID, UserID: userID, Name: mealName(planned),
			Description: mealDescription(planned), Instructions: append([]string{}, sc.meal.Instructions...), PrepMinutes: sc.meal.PrepMinutes,
			ReviewStatus: sc.meal.ReviewStatus, RecommendationReason: sc.meal.RecommendationReason, ImageUrl: sc.meal.ImageUrl}); err != nil {
			return err
		}
		if _, err := s.refreshValidation(ctx, q, userID, plan, sc.uc); err != nil {
			return err
		}
		row, err = q.GetMeal(ctx, db.GetMealParams{ID: mealID, UserID: userID})
		return err
	})
	if err != nil {
		return Meal{}, err
	}
	return s.mealDTO(ctx, s.Q, userID, row)
}
