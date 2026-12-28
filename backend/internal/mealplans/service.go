package mealplans

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"net/http"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
	"github.com/nutriq/backend/internal/profiles"
)

// AIPlanner generates plans with the AI provider. It is nil when no provider is configured, in which case requests
// with use_ai=true fail with 503 AI_NOT_CONFIGURED (never a silent fallback).
type AIPlanner interface {
	GeneratePlan(ctx context.Context, userID uuid.UUID, req GenerateRequest) (Plan, error)
	// ProposeMeal returns a single checked meal for a slot, avoiding the listed foods.
	ProposeMeal(ctx context.Context, userID uuid.UUID, st SlotTarget, avoid []string, reason string) (PlannedMeal, error)
}

type Service struct {
	Q    *db.Queries
	Tx   database.TxRunner
	AI   AIPlanner
	Now  func() time.Time
	Seed func() uint64 // optional, for deterministic tests
}

var (
	ErrAINotConfigured = httpx.NewError(http.StatusServiceUnavailable, httpx.CodeAINotConfigured,
		"AI meal planning is not configured on this server. You can generate a plan with the rule-based planner instead.")
	errPlanNotDraft = httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Only draft plans can be reviewed.")
)

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s Service) seed() uint64 {
	if s.Seed != nil {
		return s.Seed()
	}
	return uint64(time.Now().UnixNano())
}

// userContext is everything plan generation and validation need about the user.
type userContext struct {
	Profile      db.Profile
	HasProfile   bool
	Slots        []profiles.MealSlotConfig
	Targets      nutrition.Targets
	R            Restrictions
	Budget       *Budget
	Currency     string
	Loc          *time.Location
	AllFoods     []db.Food
	AllowedFoods []db.Food
}

func (s Service) loadUser(ctx context.Context, q *db.Queries, userID uuid.UUID, withFoods bool) (userContext, error) {
	uc := userContext{Currency: "NGN", Loc: time.UTC}
	reads := []func() error{
		database.IntoFound(&uc.Profile, &uc.HasProfile, func() (db.Profile, error) { return q.GetProfile(ctx, userID) }),
		database.Into(&uc.R, func() (Restrictions, error) { return LoadRestrictions(ctx, q, userID) }),
	}
	if withFoods {
		reads = append(reads, database.Into(&uc.AllFoods, func() ([]db.Food, error) { return q.ListAllFoods(ctx) }))
	}
	if err := database.Together(q, reads...); err != nil {
		return uc, err
	}
	uc.applyProfile(s.now())
	uc.AllowedFoods = filter(uc.AllFoods, uc.R.Allowed)
	return uc, nil
}

// applyProfile fills what follows from the profile, or the defaults of someone who has none yet.
func (uc *userContext) applyProfile(now time.Time) {
	if !uc.HasProfile {
		uc.Slots = profiles.DefaultSlots(3)
		uc.Targets = nutrition.Calculate(nutrition.Inputs{}, now)
		return
	}
	p := uc.Profile
	uc.Slots = profiles.FromRow(p, "").MealSlots
	uc.Currency = p.Currency
	uc.Targets = profiles.TargetsFor(p, now)
	if loc, err := time.LoadLocation(p.Timezone); err == nil {
		uc.Loc = loc
	}
	if daily := profiles.DailyBudget(p); daily != nil {
		uc.Budget = &Budget{Daily: *daily, Currency: p.Currency}
	}
}

// Today returns the user's local calendar date as a UTC-midnight time (the representation of SQL dates).
func Today(now time.Time, loc *time.Location) time.Time {
	y, m, d := now.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func (s Service) engine(uc userContext, salt uint64) *Engine {
	return &Engine{Foods: uc.AllowedFoods, R: uc.R, Targets: uc.Targets, Budget: uc.Budget,
		Rand: rand.New(rand.NewPCG(s.seed(), salt))}
}

// ---------- Generation ----------

type GenerateRequest struct {
	Period    string  `json:"period"`
	StartDate string  `json:"start_date"`
	Notes     *string `json:"notes"`
	UseAI     *bool   `json:"use_ai"`
	Confirmed bool    `json:"confirmed"`
}

func planDates(period string, start time.Time) []time.Time {
	end := start
	switch period {
	case "weekly":
		end = start.AddDate(0, 0, 6)
	case "monthly":
		end = start.AddDate(0, 1, -1)
	}
	var out []time.Time
	for d := start; !d.After(end); d = d.AddDate(0, 0, 1) {
		out = append(out, d)
	}
	return out
}

func planTitle(period string, start, end time.Time) string {
	switch period {
	case "daily":
		return "Daily plan · " + start.Format("Mon 2 Jan")
	case "weekly":
		return fmt.Sprintf("Weekly plan · %s – %s", start.Format("2 Jan"), end.Format("2 Jan"))
	}
	return fmt.Sprintf("Monthly plan · %s – %s (repeating 7-day rotation)", start.Format("2 Jan"), end.Format("2 Jan"))
}

func (s Service) Generate(ctx context.Context, userID uuid.UUID, req GenerateRequest) (Plan, error) {
	v := httpx.NewValidator()
	v.Check(slices.Contains([]string{"daily", "weekly", "monthly"}, req.Period), "period", "must be daily, weekly or monthly")
	start, okDate := httpx.ParseDate(req.StartDate)
	v.Check(okDate, "start_date", "must be a date (YYYY-MM-DD)")
	v.Check(req.Confirmed, "confirmed", "must be true: plans are only generated after you confirm")
	v.Check(req.Notes == nil || len(*req.Notes) <= 500, "notes", "must be at most 500 characters")
	if err := v.Err(); err != nil {
		return Plan{}, err
	}
	if err := s.requireAllergyAnswer(ctx, userID); err != nil {
		return Plan{}, err
	}
	if req.UseAI == nil || *req.UseAI {
		if s.AI == nil {
			return Plan{}, ErrAINotConfigured
		}
		return s.AI.GeneratePlan(ctx, userID, req)
	}
	uc, err := s.loadUser(ctx, s.Q, userID, true)
	if err != nil {
		return Plan{}, err
	}
	today := Today(s.now(), uc.Loc)
	if start.Before(today) || start.After(today.AddDate(0, 0, 60)) {
		return Plan{}, httpx.Validation(map[string]string{"start_date": "must be between today and 60 days from now"})
	}
	if !uc.Targets.Complete {
		return Plan{}, httpx.Validation(map[string]string{"profile": "Add your date of birth, height, weight and activity level so meals can be sized to your needs."})
	}
	dates := planDates(req.Period, start)
	meals, err := s.engine(uc, uint64(start.Unix())).Plan(dates, uc.Slots)
	if errors.Is(err, ErrNotEnoughFoods) {
		return Plan{}, httpx.NewError(http.StatusUnprocessableEntity, httpx.CodeValidation,
			"Your current restrictions leave too few foods in the catalogue to build balanced meals. Review your exclusions or dislikes.")
	}
	if err != nil {
		return Plan{}, err
	}
	planID, err := s.persistPlan(ctx, userID, req.Period, dates, meals, "engine", uc)
	if err != nil {
		return Plan{}, err
	}
	return s.Get(ctx, userID, planID)
}

// insertMeals stores new meals, still to be reviewed, with their items.
func insertMeals(ctx context.Context, q *db.Queries, userID, planID uuid.UUID, planned []PlannedMeal) error {
	meals := make([]db.CreateMealsParams, 0, len(planned))
	var items []db.CreateMealItemsParams
	for _, m := range planned {
		var label *string
		if m.Slot.Slot == "custom" {
			label = &m.Slot.Label
		}
		id := uuid.New()
		meals = append(meals, db.CreateMealsParams{ID: id, PlanID: planID, UserID: userID, Date: m.Date, Slot: m.Slot.Slot,
			CustomLabel: label, ScheduledTime: m.Slot.Time, Name: m.Name, Description: m.Description, Instructions: nonNil(m.Instructions),
			PrepMinutes: m.PrepMinutes, ReviewStatus: "pending", RecommendationReason: &m.Reason})
		items = append(items, itemRows(id, m.Items)...)
	}
	if err := database.All(q.CreateMeals(ctx, meals).Exec); err != nil {
		return err
	}
	return database.All(q.CreateMealItems(ctx, items).Exec)
}

func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

func itemRows(mealID uuid.UUID, items []PlannedItem) []db.CreateMealItemsParams {
	out := make([]db.CreateMealItemsParams, len(items))
	for i, it := range items {
		out[i] = db.CreateMealItemsParams{MealID: mealID, FoodID: it.Food.ID, Position: int32(i), Grams: it.Grams,
			HouseholdMeasure: HouseholdMeasure(it.Food, it.Grams)}
	}
	return out
}

// ---------- Reading ----------

type planData struct {
	plan  db.MealPlan
	meals []db.Meal
	items map[uuid.UUID][]db.MealItem
	foods map[uuid.UUID]db.Food
}

func loadPlanData(ctx context.Context, q *db.Queries, userID uuid.UUID, plan db.MealPlan) (planData, error) {
	pd := planData{plan: plan, items: map[uuid.UUID][]db.MealItem{}, foods: map[uuid.UUID]db.Food{}}
	var err error
	pd.meals, err = q.ListMealsByPlan(ctx, db.ListMealsByPlanParams{PlanID: plan.ID, UserID: userID})
	if err != nil {
		return pd, err
	}
	if err := loadItems(ctx, q, pd.meals, pd.items, pd.foods); err != nil {
		return pd, err
	}
	return pd, nil
}

// loadItems fills items (by meal) and their foods for the given meals.
func loadItems(ctx context.Context, q *db.Queries, meals []db.Meal, items map[uuid.UUID][]db.MealItem, foodByID map[uuid.UUID]db.Food) error {
	if len(meals) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(meals))
	for i, m := range meals {
		ids[i] = m.ID
	}
	rows, err := q.ListItemsForMeals(ctx, ids)
	if err != nil {
		return err
	}
	var foodIDs []uuid.UUID
	for _, it := range rows {
		items[it.MealID] = append(items[it.MealID], it)
		if _, ok := foodByID[it.FoodID]; !ok && !slices.Contains(foodIDs, it.FoodID) {
			foodIDs = append(foodIDs, it.FoodID)
		}
	}
	if len(foodIDs) > 0 {
		fs, err := q.GetFoodsByIDs(ctx, foodIDs)
		if err != nil {
			return err
		}
		for _, f := range fs {
			foodByID[f.ID] = f
		}
	}
	return nil
}

func (pd planData) build(currency string) Plan {
	out := Plan{PlanSummary: Summary(pd.plan), Targets: decodeTargets(pd.plan.Targets), Validation: decodeValidation(pd.plan.Validation), Days: []PlanDay{}}
	idx := map[string]int{}
	for _, m := range pd.meals {
		meal := BuildMeal(m, pd.items[m.ID], pd.foods, currency)
		i, ok := idx[meal.Date]
		if !ok {
			i = len(out.Days)
			idx[meal.Date] = i
			out.Days = append(out.Days, PlanDay{Date: meal.Date, Meals: []Meal{}})
		}
		out.Days[i].Meals = append(out.Days[i].Meals, meal)
		out.Days[i].Totals = out.Days[i].Totals.Add(meal.Totals)
	}
	for i := range out.Days {
		out.Days[i].Totals = out.Days[i].Totals.Rounded()
	}
	return out
}

func (s Service) currency(ctx context.Context, q *db.Queries, userID uuid.UUID) string {
	if p, err := q.GetProfile(ctx, userID); err == nil {
		return p.Currency
	}
	return "NGN"
}

func notFound(err error) error {
	if database.IsNotFound(err) {
		return httpx.ErrNotFound
	}
	return err
}

func (s Service) Get(ctx context.Context, userID, planID uuid.UUID) (Plan, error) {
	plan, err := s.Q.GetMealPlan(ctx, db.GetMealPlanParams{ID: planID, UserID: userID})
	if err != nil {
		return Plan{}, notFound(err)
	}
	return s.full(ctx, userID, plan)
}

func (s Service) full(ctx context.Context, userID uuid.UUID, plan db.MealPlan) (Plan, error) {
	var pd planData
	var currency string
	err := database.Together(s.Q,
		database.Into(&pd, func() (planData, error) { return loadPlanData(ctx, s.Q, userID, plan) }),
		func() error { currency = s.currency(ctx, s.Q, userID); return nil })
	if err != nil {
		return Plan{}, err
	}
	return pd.build(currency), nil
}

func (s Service) Active(ctx context.Context, userID uuid.UUID) (Plan, error) {
	plan, err := s.Q.GetActiveMealPlan(ctx, userID)
	if err != nil {
		return Plan{}, notFound(err)
	}
	return s.full(ctx, userID, plan)
}

func (s Service) List(ctx context.Context, userID uuid.UUID, status string) ([]PlanSummary, error) {
	var st *string
	if status != "" {
		if !slices.Contains([]string{"draft", "active", "archived", "needs_revalidation"}, status) {
			return nil, httpx.Validation(map[string]string{"status": "must be draft, active, archived or needs_revalidation"})
		}
		st = &status
	}
	rows, err := s.Q.ListMealPlans(ctx, db.ListMealPlansParams{UserID: userID, Status: st})
	if err != nil {
		return nil, err
	}
	out := make([]PlanSummary, len(rows))
	for i, r := range rows {
		out[i] = Summary(r)
	}
	return out, nil
}

func (s Service) Delete(ctx context.Context, userID, planID uuid.UUID) error {
	n, err := s.Q.DeleteMealPlan(ctx, db.DeleteMealPlanParams{ID: planID, UserID: userID})
	if err != nil {
		return err
	}
	if n == 0 {
		if _, err := s.Q.GetMealPlan(ctx, db.GetMealPlanParams{ID: planID, UserID: userID}); err != nil {
			return notFound(err)
		}
		return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Only draft or archived plans can be deleted.")
	}
	return nil
}

// ---------- Validation ----------

func (s Service) validationFor(pd planData, uc userContext) Validation {
	return Validate(ValidationInput{Meals: pd.meals, Items: pd.items, Foods: pd.foods, R: uc.R,
		Targets: decodeTargets(pd.plan.Targets), Budget: uc.Budget, Now: s.now()})
}

// refreshValidation recomputes and stores a plan's validation against the user's current restrictions.
func (s Service) refreshValidation(ctx context.Context, q *db.Queries, userID uuid.UUID, plan db.MealPlan, uc userContext) (Validation, error) {
	pd, err := loadPlanData(ctx, q, userID, plan)
	if err != nil {
		return Validation{}, err
	}
	v := s.validationFor(pd, uc)
	raw, _ := json.Marshal(v)
	return v, q.SetMealPlanValidation(ctx, db.SetMealPlanValidationParams{ID: plan.ID, UserID: userID, Validation: raw})
}

func (s Service) Validate(ctx context.Context, userID, planID uuid.UUID) (Validation, error) {
	uc, err := s.loadUser(ctx, s.Q, userID, false)
	if err != nil {
		return Validation{}, err
	}
	var v Validation
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		plan, err := q.GetMealPlanForUpdate(ctx, db.GetMealPlanForUpdateParams{ID: planID, UserID: userID})
		if err != nil {
			return notFound(err)
		}
		v, err = s.refreshValidation(ctx, q, userID, plan, uc)
		return err
	})
	return v, err
}

// ---------- Review, replace, activate, revalidate ----------

func (s Service) Review(ctx context.Context, userID, planID, mealID uuid.UUID, decision string) (Meal, error) {
	status := map[string]string{"accept": "accepted", "reject": "rejected"}[decision]
	if status == "" {
		return Meal{}, httpx.Validation(map[string]string{"decision": "must be accept or reject"})
	}
	var row db.Meal
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		plan, err := q.GetMealPlanForUpdate(ctx, db.GetMealPlanForUpdateParams{ID: planID, UserID: userID})
		if err != nil {
			return notFound(err)
		}
		if plan.Status != "draft" {
			return errPlanNotDraft
		}
		m, err := q.GetMeal(ctx, db.GetMealParams{ID: mealID, UserID: userID})
		if err != nil || m.PlanID != planID {
			return httpx.ErrNotFound
		}
		row, err = q.SetMealReview(ctx, db.SetMealReviewParams{ID: mealID, UserID: userID, ReviewStatus: status})
		return err
	})
	if err != nil {
		return Meal{}, err
	}
	return s.mealDTO(ctx, s.Q, userID, row)
}

func (s Service) mealDTO(ctx context.Context, q *db.Queries, userID uuid.UUID, m db.Meal) (Meal, error) {
	items := map[uuid.UUID][]db.MealItem{}
	fs := map[uuid.UUID]db.Food{}
	if err := loadItems(ctx, q, []db.Meal{m}, items, fs); err != nil {
		return Meal{}, err
	}
	return BuildMeal(m, items[m.ID], fs, s.currency(ctx, q, userID)), nil
}

type ReplaceRequest struct {
	Reason *string `json:"reason"`
	UseAI  *bool   `json:"use_ai"`
}

// slotTargetFor returns the calorie/protein target for a meal's slot under the plan's targets.
func slotTargetFor(m db.Meal, slots []profiles.MealSlotConfig, t nutrition.Targets) SlotTarget {
	label := m.Slot
	if m.CustomLabel != nil {
		label = *m.CustomLabel
	}
	cfg := profiles.MealSlotConfig{Slot: m.Slot, Label: label, Time: m.ScheduledTime, Enabled: true}
	found := false
	for i, s := range slots {
		if s.Slot == m.Slot && (m.Slot != "custom" || s.Label == label) {
			slots = slices.Clone(slots)
			slots[i].Enabled = true
			cfg.Label = s.Label
			found = true
			break
		}
	}
	if !found {
		slots = append(slices.Clone(slots), cfg)
	}
	for _, st := range SlotTargets(slots, t) {
		if st.Slot.Slot == m.Slot && st.Slot.Label == cfg.Label {
			st.Slot.Time = m.ScheduledTime
			return st
		}
	}
	return SlotTarget{Slot: cfg, Calories: t.Calories / 3, ProteinG: t.ProteinG / 3}
}

func (s Service) Replace(ctx context.Context, userID, planID, mealID uuid.UUID, req ReplaceRequest) (Meal, error) {
	if req.Reason != nil && len(*req.Reason) > 300 {
		return Meal{}, httpx.Validation(map[string]string{"reason": "must be at most 300 characters"})
	}
	uc, err := s.loadUser(ctx, s.Q, userID, true)
	if err != nil {
		return Meal{}, err
	}
	// The AI proposal is fetched before the transaction (it can take seconds); it is re-checked inside it.
	var aiMeal *PlannedMeal
	if req.UseAI != nil && *req.UseAI {
		if s.AI == nil {
			return Meal{}, ErrAINotConfigured
		}
		st, current, err := s.SlotTargetForMeal(ctx, userID, planID, mealID)
		if err != nil {
			return Meal{}, err
		}
		reason := ""
		if req.Reason != nil {
			reason = httpx.CleanText(*req.Reason, 300)
		}
		pm, err := s.AI.ProposeMeal(ctx, userID, st, []string{current.Name}, reason)
		if err != nil {
			return Meal{}, err
		}
		aiMeal = &pm
	}
	return s.replaceCore(ctx, userID, planID, mealID, req.Reason, aiMeal, uc)
}

// ReplaceWithProposal replaces a meal in a draft plan with an AI-proposed meal (assistant replace_meal tool).
// Active plans are never changed by the AI; the user replaces meals there from the app.
func (s Service) ReplaceWithProposal(ctx context.Context, userID, planID, mealID uuid.UUID, pm ProposalMeal) (Meal, error) {
	plan, err := s.Q.GetMealPlan(ctx, db.GetMealPlanParams{ID: planID, UserID: userID})
	if err != nil {
		return Meal{}, notFound(err)
	}
	if plan.Status != "draft" {
		return Meal{}, httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Only meals in draft plans can be changed by the assistant.")
	}
	st, _, err := s.SlotTargetForMeal(ctx, userID, planID, mealID)
	if err != nil {
		return Meal{}, err
	}
	planned, err := s.CheckProposedMeal(ctx, userID, st, pm)
	if err != nil {
		return Meal{}, err
	}
	uc, err := s.loadUser(ctx, s.Q, userID, true)
	if err != nil {
		return Meal{}, err
	}
	return s.replaceCore(ctx, userID, planID, mealID, nil, &planned, uc)
}

func (s Service) replaceCore(ctx context.Context, userID, planID, mealID uuid.UUID, userReason *string, aiMeal *PlannedMeal, uc userContext) (Meal, error) {
	req := ReplaceRequest{Reason: userReason}
	var row db.Meal
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		plan, err := q.GetMealPlanForUpdate(ctx, db.GetMealPlanForUpdateParams{ID: planID, UserID: userID})
		if err != nil {
			return notFound(err)
		}
		if plan.Status == "archived" {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Archived plans cannot be changed.")
		}
		m, err := q.GetMealForUpdate(ctx, db.GetMealForUpdateParams{ID: mealID, UserID: userID})
		if err != nil || m.PlanID != planID {
			return httpx.ErrNotFound
		}
		if m.Status != "planned" {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Only meals you have not completed or skipped can be replaced.")
		}
		current, err := q.ListItemsForMeal(ctx, m.ID)
		if err != nil {
			return err
		}
		avoid := map[uuid.UUID]bool{}
		for _, it := range current {
			avoid[it.FoodID] = true
		}
		targets := decodeTargets(plan.Targets)
		st := slotTargetFor(m, uc.Slots, targets)
		eng := s.engine(uc, uint64(time.Now().UnixNano()))
		eng.Targets = targets
		var planned PlannedMeal
		if aiMeal != nil {
			planned = *aiMeal
			for _, it := range planned.Items {
				if msg := uc.R.Violation(it.Food); msg != "" {
					return ErrAIOutputInvalid
				}
			}
		}
		// Prefer a meal that shares no food with the current one; retry a few times before accepting overlap.
		for attempt := 0; aiMeal == nil && attempt < 6; attempt++ {
			planned, err = eng.Meal(st, avoid)
			if err != nil {
				break
			}
			if !slices.ContainsFunc(planned.Items, func(it PlannedItem) bool { return avoid[it.Food.ID] }) {
				break
			}
		}
		if errors.Is(err, ErrNotEnoughFoods) {
			return httpx.NewError(http.StatusUnprocessableEntity, httpx.CodeValidation, "No alternative meal fits your current restrictions.")
		}
		if err != nil {
			return err
		}
		review := "accepted"
		if plan.Status == "draft" {
			review = "pending"
		}
		reason := planned.Reason
		if req.Reason != nil {
			if r := httpx.CleanText(*req.Reason, 300); r != "" {
				reason = "Replaced at your request (" + r + "). " + reason
			}
		}
		row, err = q.ReplaceMealContent(ctx, db.ReplaceMealContentParams{ID: m.ID, UserID: userID, Name: planned.Name,
			Description: planned.Description, Instructions: nonNil(planned.Instructions), PrepMinutes: planned.PrepMinutes,
			ReviewStatus: review, RecommendationReason: &reason})
		if err != nil {
			return err
		}
		if err := q.DeleteMealItems(ctx, m.ID); err != nil {
			return err
		}
		if err := database.All(q.CreateMealItems(ctx, itemRows(m.ID, planned.Items)).Exec); err != nil {
			return err
		}
		_, err = s.refreshValidation(ctx, q, userID, plan, uc)
		return err
	})
	if err != nil {
		return Meal{}, err
	}
	return s.mealDTO(ctx, s.Q, userID, row)
}

func (s Service) Activate(ctx context.Context, userID, planID uuid.UUID) (Plan, error) {
	uc, err := s.loadUser(ctx, s.Q, userID, false)
	if err != nil {
		return Plan{}, err
	}
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		plan, err := q.GetMealPlanForUpdate(ctx, db.GetMealPlanForUpdateParams{ID: planID, UserID: userID})
		if err != nil {
			return notFound(err)
		}
		switch plan.Status {
		case "needs_revalidation":
			return httpx.NewError(http.StatusConflict, httpx.CodePlanNeedsRevalidate, "Your restrictions changed. Revalidate this plan before activating it.")
		case "active":
			return nil
		case "archived":
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Archived plans cannot be activated. Generate a new plan instead.")
		}
		pd, err := loadPlanData(ctx, q, userID, plan)
		if err != nil {
			return err
		}
		pending, rejected := 0, 0
		for _, m := range pd.meals {
			switch m.ReviewStatus {
			case "pending":
				pending++
			case "rejected":
				rejected++
			}
		}
		v := s.validationFor(pd, uc)
		raw, _ := json.Marshal(v)
		if err := q.SetMealPlanValidation(ctx, db.SetMealPlanValidationParams{ID: plan.ID, UserID: userID, Validation: raw}); err != nil {
			return err
		}
		if pending > 0 || rejected > 0 || !v.Valid {
			details := map[string]string{}
			if pending > 0 {
				details["pending_meals"] = fmt.Sprint(pending)
			}
			if rejected > 0 {
				details["rejected_meals"] = fmt.Sprint(rejected)
			}
			if !v.Valid {
				n := 0
				for _, is := range v.Issues {
					if is.Severity == "error" {
						n++
					}
				}
				details["validation_errors"] = fmt.Sprint(n)
			}
			return httpx.NewError(http.StatusConflict, httpx.CodePlanNotReady,
				"Accept every meal (replace any you rejected) and resolve validation errors before activating.").WithDetails(details)
		}
		if err := q.ArchiveActivePlans(ctx, userID); err != nil {
			return err
		}
		if today := Today(s.now(), uc.Loc); plan.StartDate.Before(today) {
			days := int32(today.Sub(plan.StartDate).Hours() / 24)
			if err := q.ShiftPlanDates(ctx, db.ShiftPlanDatesParams{Days: days, PlanID: plan.ID, UserID: userID}); err != nil {
				return err
			}
		}
		_, err = q.SetMealPlanStatus(ctx, db.SetMealPlanStatusParams{ID: plan.ID, UserID: userID, Status: "active"})
		return err
	})
	if err != nil {
		return Plan{}, err
	}
	return s.Get(ctx, userID, planID)
}

func (s Service) Revalidate(ctx context.Context, userID, planID uuid.UUID) (Plan, error) {
	uc, err := s.loadUser(ctx, s.Q, userID, false)
	if err != nil {
		return Plan{}, err
	}
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		plan, err := q.GetMealPlanForUpdate(ctx, db.GetMealPlanForUpdateParams{ID: planID, UserID: userID})
		if err != nil {
			return notFound(err)
		}
		if plan.Status != "needs_revalidation" {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "This plan does not need revalidation.")
		}
		v, err := s.refreshValidation(ctx, q, userID, plan, uc)
		if err != nil || !v.Valid {
			return err
		}
		_, err = q.RestorePlanStatus(ctx, db.RestorePlanStatusParams{ID: plan.ID, UserID: userID})
		return err
	})
	if err != nil {
		return Plan{}, err
	}
	return s.Get(ctx, userID, planID)
}

// requireAllergyAnswer refuses to suggest food until the user has told us about allergies: an empty allergy list
// with status "unknown" is never treated as allergy-free.
func (s Service) requireAllergyAnswer(ctx context.Context, userID uuid.UUID) error {
	p, err := s.Q.GetProfile(ctx, userID)
	if err != nil && !database.IsNotFound(err) {
		return err
	}
	if err != nil || p.AllergyStatus == "unknown" {
		return httpx.Validation(map[string]string{"allergy_status": "Tell us whether you have any food allergies (Profile, Allergies) before we suggest meals."})
	}
	return nil
}
