package mealplans

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
)

// MealPlanProposal is the structured output the AI must produce (ADR-003). It references catalogue foods only;
// all nutrition numbers are recomputed by the backend, never taken from the model.
type MealPlanProposal struct {
	Period    string        `json:"period"`
	StartDate string        `json:"start_date"`
	Days      []ProposalDay `json:"days"`
}

type ProposalDay struct {
	Meals []ProposalMeal `json:"meals"`
}

type ProposalMeal struct {
	Slot         string         `json:"slot"`
	Name         string         `json:"name"`
	Description  string         `json:"description"`
	Items        []ProposalItem `json:"items"`
	Instructions []string       `json:"instructions"`
	PrepMinutes  *int32         `json:"prep_minutes"`
	Reason       string         `json:"reason"`
}

type ProposalItem struct {
	FoodID uuid.UUID `json:"food_id"`
	Grams  float64   `json:"grams"`
}

// ProposalError lists problems the model must fix; it is returned to the model as a tool error for repair.
type ProposalError struct{ Problems []string }

func (e *ProposalError) Error() string { return "invalid proposal: " + strings.Join(e.Problems, "; ") }

// ErrAIOutputInvalid is returned when the model could not produce a valid proposal after repair attempts.
var ErrAIOutputInvalid = httpx.NewError(http.StatusBadGateway, httpx.CodeAIOutputInvalid,
	"The AI couldn’t produce a plan that meets your restrictions and targets this time. Please try again or use the rule-based planner.")

// ProposalDays returns how many distinct days a proposal for the period must contain (monthly = 7-day rotation).
func ProposalDays(period string) int {
	if period == "daily" {
		return 1
	}
	return 7
}

// PlanningContext is what the AI needs to plan: targets, enabled slots with their targets, and allowed foods.
type PlanningContext struct {
	Targets      nutrition.Targets
	SlotTargets  []SlotTarget
	AllowedFoods []db.Food
	Restrictions Restrictions
	Currency     string
	Budget       *Budget
	Today        time.Time
}

func (s Service) PlanningContext(ctx context.Context, userID uuid.UUID) (PlanningContext, error) {
	uc, err := s.loadUser(ctx, s.Q, userID, true)
	if err != nil {
		return PlanningContext{}, err
	}
	return PlanningContext{Targets: uc.Targets, SlotTargets: SlotTargets(uc.Slots, uc.Targets), AllowedFoods: uc.AllowedFoods,
		Restrictions: uc.R, Currency: uc.Currency, Budget: uc.Budget, Today: Today(s.now(), uc.Loc)}, nil
}

// buildProposedMeal checks one proposed meal and rescales its portions toward the slot target.
func buildProposedMeal(pm ProposalMeal, st SlotTarget, foodByID map[uuid.UUID]db.Food, r Restrictions, where string) (PlannedMeal, []string) {
	var problems []string
	if len(pm.Items) == 0 || len(pm.Items) > 6 {
		problems = append(problems, where+": a meal needs 1-6 items")
	}
	var items []PlannedItem
	for _, it := range pm.Items {
		f, ok := foodByID[it.FoodID]
		switch {
		case !ok:
			problems = append(problems, fmt.Sprintf("%s: food_id %s is not in the catalogue (use search_food_database)", where, it.FoodID))
		case r.Violation(f) != "":
			problems = append(problems, fmt.Sprintf("%s: %s", where, r.Violation(f)))
		case r.Disliked[f.ID]:
			problems = append(problems, fmt.Sprintf("%s: the user dislikes %s", where, f.Name))
		case it.Grams < 5 || it.Grams > 1000:
			problems = append(problems, fmt.Sprintf("%s: grams for %s must be between 5 and 1000", where, f.Name))
		default:
			items = append(items, PlannedItem{Food: f, Grams: it.Grams})
		}
	}
	if len(problems) > 0 {
		return PlannedMeal{}, problems
	}
	// Rescale toward the slot target, keeping the model's proportions.
	kcal := 0.0
	for _, it := range items {
		kcal += it.Grams * density(it.Food)
	}
	if kcal > 0 && st.Calories > 0 {
		rescale(items, st.Calories)
	}
	name := httpx.CleanText(pm.Name, 80)
	if name == "" {
		name = mealName(items)
	}
	desc := httpx.CleanText(pm.Description, 300)
	if desc == "" {
		desc = mealDescription(items)
	}
	var instr []string
	for _, s := range pm.Instructions {
		if s = httpx.CleanText(s, 200); s != "" && len(instr) < 10 {
			instr = append(instr, s)
		}
	}
	if instr == nil {
		instr = []string{}
	}
	reason := httpx.CleanText(pm.Reason, 300)
	m := PlannedMeal{Slot: st.Slot, Name: name, Description: desc, Reason: reason, Items: items, Instructions: instr}
	if pm.PrepMinutes != nil && *pm.PrepMinutes > 0 && *pm.PrepMinutes <= 600 {
		m.PrepMinutes = pm.PrepMinutes
	}
	return m, nil
}

// CreateFromProposal validates an AI proposal and stores it as a draft plan (source "ai", every meal pending).
// A *ProposalError means the model should repair its output.
func (s Service) CreateFromProposal(ctx context.Context, userID uuid.UUID, p MealPlanProposal) (Plan, error) {
	uc, err := s.loadUser(ctx, s.Q, userID, true)
	if err != nil {
		return Plan{}, err
	}
	if !slices.Contains([]string{"daily", "weekly", "monthly"}, p.Period) {
		return Plan{}, &ProposalError{[]string{"period must be daily, weekly or monthly"}}
	}
	start, ok := httpx.ParseDate(p.StartDate)
	today := Today(s.now(), uc.Loc)
	if !ok || start.Before(today) || start.After(today.AddDate(0, 0, 60)) {
		return Plan{}, &ProposalError{[]string{"start_date must be a YYYY-MM-DD date between today (" + today.Format(time.DateOnly) + ") and 60 days ahead"}}
	}
	if !uc.Targets.Complete {
		return Plan{}, httpx.Validation(map[string]string{"profile": "Add your date of birth, height, weight and activity level so meals can be sized to your needs."})
	}
	want := ProposalDays(p.Period)
	if len(p.Days) != want {
		return Plan{}, &ProposalError{[]string{fmt.Sprintf("a %s plan needs exactly %d day(s) in days[]", p.Period, want)}}
	}
	foodByID := map[uuid.UUID]db.Food{}
	for _, f := range uc.AllFoods {
		foodByID[f.ID] = f
	}
	targets := SlotTargets(uc.Slots, uc.Targets)
	dates := planDates(p.Period, start)
	var planned []PlannedMeal
	var problems []string
	for di, day := range p.Days {
		bySlot := map[string]ProposalMeal{}
		for _, m := range day.Meals {
			bySlot[m.Slot] = m
		}
		for _, st := range targets {
			pm, ok := bySlot[st.Slot.Slot]
			where := fmt.Sprintf("day %d %s", di+1, st.Slot.Slot)
			if !ok {
				problems = append(problems, where+": missing (every day needs one meal per enabled slot)")
				continue
			}
			m, errs := buildProposedMeal(pm, st, foodByID, uc.R, where)
			problems = append(problems, errs...)
			m.Date = dates[di]
			planned = append(planned, m)
		}
	}
	if len(problems) > 0 {
		return Plan{}, &ProposalError{problems}
	}
	// Expand a 7-day rotation across the month.
	for i := len(p.Days); i < len(dates); i++ {
		for _, m := range planned[(i-7)*len(targets) : (i-6)*len(targets)] {
			cp := m
			cp.Date = dates[i]
			planned = append(planned, cp)
		}
	}
	if errs := preValidate(planned, uc, s.now()); len(errs) > 0 {
		return Plan{}, &ProposalError{errs}
	}
	id, err := s.persistPlan(ctx, userID, p.Period, dates, planned, "ai", uc)
	if err != nil {
		return Plan{}, err
	}
	return s.Get(ctx, userID, id)
}

// preValidate runs the validator on unsaved meals and returns its errors as repair instructions.
func preValidate(planned []PlannedMeal, uc userContext, now time.Time) []string {
	in := ValidationInput{Items: map[uuid.UUID][]db.MealItem{}, Foods: map[uuid.UUID]db.Food{}, R: uc.R, Targets: uc.Targets, Budget: uc.Budget, Now: now}
	for _, m := range planned {
		row := db.Meal{ID: uuid.New(), Date: m.Date, Name: m.Name, Slot: m.Slot.Slot}
		in.Meals = append(in.Meals, row)
		for _, it := range m.Items {
			in.Items[row.ID] = append(in.Items[row.ID], db.MealItem{ID: uuid.New(), MealID: row.ID, FoodID: it.Food.ID, Grams: it.Grams})
			in.Foods[it.Food.ID] = it.Food
		}
	}
	var out []string
	for _, is := range Validate(in).Issues {
		if is.Severity == "error" {
			msg := is.Message
			if is.Date != nil {
				msg = *is.Date + ": " + msg
			}
			out = append(out, msg)
		}
	}
	return out
}

// persistPlan inserts a draft plan with its meals and stores its validation.
func (s Service) persistPlan(ctx context.Context, userID uuid.UUID, period string, dates []time.Time, meals []PlannedMeal, source string, uc userContext) (uuid.UUID, error) {
	targetsJSON, _ := json.Marshal(uc.Targets)
	var planID uuid.UUID
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		plan, err := q.CreateMealPlan(ctx, db.CreateMealPlanParams{UserID: userID, Title: planTitle(period, dates[0], dates[len(dates)-1]),
			Period: period, StartDate: dates[0], EndDate: dates[len(dates)-1], Source: source, Targets: targetsJSON})
		if err != nil {
			return err
		}
		planID = plan.ID
		for _, m := range meals {
			if err := insertMeal(ctx, q, userID, plan.ID, m, "pending"); err != nil {
				return err
			}
		}
		_, err = s.refreshValidation(ctx, q, userID, plan, uc)
		return err
	})
	return planID, err
}

// SlotTargetForMeal exposes the slot target of an existing meal (used by the AI meal replacement).
func (s Service) SlotTargetForMeal(ctx context.Context, userID, planID, mealID uuid.UUID) (SlotTarget, db.Meal, error) {
	uc, err := s.loadUser(ctx, s.Q, userID, false)
	if err != nil {
		return SlotTarget{}, db.Meal{}, err
	}
	plan, err := s.Q.GetMealPlan(ctx, db.GetMealPlanParams{ID: planID, UserID: userID})
	if err != nil {
		return SlotTarget{}, db.Meal{}, notFound(err)
	}
	m, err := s.Q.GetMeal(ctx, db.GetMealParams{ID: mealID, UserID: userID})
	if err != nil || m.PlanID != planID {
		return SlotTarget{}, db.Meal{}, httpx.ErrNotFound
	}
	return slotTargetFor(m, uc.Slots, decodeTargets(plan.Targets)), m, nil
}

// CheckProposedMeal validates and rescales a single AI meal for a slot (no I/O besides loading the user).
func (s Service) CheckProposedMeal(ctx context.Context, userID uuid.UUID, st SlotTarget, pm ProposalMeal) (PlannedMeal, error) {
	uc, err := s.loadUser(ctx, s.Q, userID, true)
	if err != nil {
		return PlannedMeal{}, err
	}
	foodByID := map[uuid.UUID]db.Food{}
	for _, f := range uc.AllFoods {
		foodByID[f.ID] = f
	}
	m, problems := buildProposedMeal(pm, st, foodByID, uc.R, "meal")
	if len(problems) > 0 {
		return PlannedMeal{}, &ProposalError{problems}
	}
	return m, nil
}

// rescale moves portions toward a calorie target, keeping the proposed proportions where portion bounds allow
// and spreading any remaining gap over items that still have room.
func rescale(items []PlannedItem, target float64) {
	kcal := func() float64 {
		t := 0.0
		for _, it := range items {
			t += it.Grams * density(it.Food)
		}
		return t
	}
	for pass := 0; pass < 4; pass++ {
		cur := kcal()
		if cur <= 0 || math.Abs(target-cur)/target < 0.03 {
			break
		}
		f := target / cur
		for i := range items {
			items[i].Grams = clampGrams(items[i].Food, items[i].Grams*f)
		}
	}
	for i := range items {
		items[i].Grams = roundTo5(items[i].Grams)
	}
}
