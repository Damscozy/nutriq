package assistant

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/integrations/delivery"
	"github.com/nutriq/backend/internal/integrations/openai"
	"github.com/nutriq/backend/internal/mealplans"
	"github.com/nutriq/backend/internal/nutrition"
	"github.com/nutriq/backend/internal/preferences"
	"github.com/nutriq/backend/internal/profiles"
)

// Deps are the domain services the tools call. Every call is scoped to the conversation owner's user id.
type Deps struct {
	Q        *db.Queries
	Profiles profiles.Service
	Prefs    preferences.Service
	Plans    mealplans.Service
	Delivery *delivery.Client
	// Gate checks subscription entitlements (subscriptions.Gate). Nil disables the checks (tests only).
	Gate mealplans.EntitlementGate
	Now  func() time.Time
}

// planEntitlement refuses AI-built plans and meal swaps for users whose tier lacks advanced_meal_plans. The
// model is told why, so it can explain and point to the rule-based planner instead.
func (d Deps) planEntitlement(ctx context.Context, uid uuid.UUID) error {
	if d.Gate == nil {
		return nil
	}
	if err := d.Gate.Require(ctx, uid, mealplans.EntAdvancedPlans); err != nil {
		var he *httpx.Error
		if errors.As(err, &he) && he.Code == httpx.CodePremiumRequired {
			return errTool{"The user's NutriQ plan does not include AI-built meal plans or AI meal swaps. Do not retry. Tell them this needs NutriQ Plus or Premium (they can upgrade from Profile), and that the rule-based planner in My Plan is free."}
		}
		return err
	}
	return nil
}

func (d Deps) now() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

// Attachments are returned with the assistant message so the app can link to what the tools touched.
type Attachments struct {
	MealPlanID *uuid.UUID  `json:"meal_plan_id,omitempty"`
	MealIDs    []uuid.UUID `json:"meal_ids,omitempty"`
	FoodIDs    []uuid.UUID `json:"food_ids,omitempty"`
}

func (a Attachments) empty() bool {
	return a.MealPlanID == nil && len(a.MealIDs) == 0 && len(a.FoodIDs) == 0
}

type turnState struct {
	userID          uuid.UUID
	attach          Attachments
	proposal        func(planID uuid.UUID)
	generateFailure int
}

type Tool struct {
	Def openai.ToolDef
	Run func(ctx context.Context, d Deps, st *turnState, args json.RawMessage) (any, error)
}

// errTool is a problem the model should see and correct (returned as the tool result, not as a failure).
type errTool struct{ msg string }

func (e errTool) Error() string { return e.msg }

func decodeArgs(raw json.RawMessage, dst any) error {
	if len(bytes.TrimSpace(raw)) == 0 {
		raw = []byte("{}")
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return errTool{"invalid arguments: " + err.Error()}
	}
	return nil
}

func schema(s string) json.RawMessage { return json.RawMessage(s) }

const proposalMealSchema = `{"type":"object","required":["slot","name","items","reason"],"additionalProperties":false,"properties":{
 "slot":{"type":"string","enum":["breakfast","morning_snack","lunch","afternoon_snack","dinner","custom"]},
 "name":{"type":"string","maxLength":80},"description":{"type":"string","maxLength":300},
 "items":{"type":"array","minItems":1,"maxItems":6,"items":{"type":"object","required":["food_id","grams"],"additionalProperties":false,
   "properties":{"food_id":{"type":"string","description":"id from search_food_database"},"grams":{"type":"number","minimum":5,"maximum":1000}}}},
 "instructions":{"type":"array","items":{"type":"string"},"maxItems":10},"prep_minutes":{"type":"integer","minimum":1,"maximum":600},
 "reason":{"type":"string","maxLength":300,"description":"why this meal suits the user"}}}`

// compactFood is what the model sees for a food: catalogue numbers only.
type compactFood struct {
	ID                 uuid.UUID        `json:"food_id"`
	Name               string           `json:"name"`
	Category           string           `json:"category"`
	MealRoles          []string         `json:"meal_roles"`
	ServingG           float64          `json:"serving_g"`
	Serving            string           `json:"serving"`
	Per100g            nutrition.Macros `json:"per_100g"`
	PricePer100g       *float64         `json:"price_per_100g,omitempty"`
	VerificationStatus string           `json:"verification_status"`
}

func compact(f db.Food) compactFood {
	return compactFood{ID: f.ID, Name: f.Name, Category: f.Category, MealRoles: f.MealRoles, ServingG: f.ServingSizeG,
		Serving: f.ServingDescription, Per100g: foods.Per100Macros(f), PricePer100g: foods.PriceFor(f, 100), VerificationStatus: f.VerificationStatus}
}

func ageOn(dob *time.Time, now time.Time) *int {
	if dob == nil {
		return nil
	}
	a := now.Year() - dob.Year()
	if now.YearDay() < dob.YearDay() {
		a--
	}
	return &a
}

func registry() map[string]Tool {
	tools := []Tool{
		{
			Def: openai.ToolDef{Name: "get_user_profile", Description: "The user's goal, body metrics, activity, diet, meal schedule, budget and daily nutrition targets.",
				Parameters: schema(`{"type":"object","properties":{},"additionalProperties":false}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, _ json.RawMessage) (any, error) {
				p, err := d.Profiles.Get(ctx, st.userID)
				if err != nil {
					return nil, err
				}
				t, err := d.Profiles.Targets(ctx, st.userID)
				if err != nil {
					return nil, err
				}
				var dob *time.Time
				if p.DateOfBirth != nil {
					if v, ok := httpx.ParseDate(*p.DateOfBirth); ok {
						dob = &v
					}
				}
				// No email, date of birth or other identifiers are sent to the model (ADR-003).
				return map[string]any{"first_name": p.FirstName, "age": ageOn(dob, d.now()), "biological_sex": p.BiologicalSex, "height_cm": p.HeightCm,
					"weight_kg": p.WeightKg, "target_weight_kg": p.TargetWeightKg, "goal": p.Goal, "secondary_goals": p.SecondaryGoals,
					"goal_description": p.GoalDescription, "dietary_restrictions": p.DietaryRestrictions.DietaryRestrictions,
					"activity_level": p.ActivityLevel, "work_routine": p.WorkRoutine, "meal_slots": p.MealSlots, "meal_preferences": p.MealPreferences, "budget_amount": p.BudgetAmount,
					"budget_min_amount": p.BudgetMinAmount,
					"budget_period":     p.BudgetPeriod, "currency": p.Currency, "targets": t}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "get_dietary_preferences", Description: "Allergies (with allergy_status: unknown means NOT confirmed allergy-free), dietary restrictions, favourite and disliked foods, excluded ingredients, intolerances, food categories and cuisines.",
				Parameters: schema(`{"type":"object","properties":{},"additionalProperties":false}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, _ json.RawMessage) (any, error) {
				p, err := d.Prefs.Get(ctx, st.userID)
				if err != nil {
					return nil, err
				}
				prof, err := d.Profiles.Get(ctx, st.userID)
				if err != nil {
					return nil, err
				}
				names := func(ids []uuid.UUID) []string {
					out := []string{}
					if len(ids) == 0 {
						return out
					}
					fs, _ := d.Q.GetFoodsByIDs(ctx, ids)
					for _, f := range fs {
						out = append(out, f.Name)
					}
					return out
				}
				return map[string]any{"favourite_foods": names(p.FavouriteFoodIDs), "disliked_foods": names(p.DislikedFoodIDs),
					"excluded_ingredients": p.ExcludedIngredients, "allergy_status": prof.AllergyStatus, "allergies": prof.Allergies.Allergies,
					"dietary_restrictions": prof.DietaryRestrictions.DietaryRestrictions, "intolerances": p.Intolerances,
					"food_categories": prof.FoodCategories, "cuisines": prof.Cuisines, "food_preference_notes": prof.FoodPreferenceNotes}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "search_food_database", Description: "Search the food catalogue. Only returns foods that are safe for this user's diet, allergies, intolerances and exclusions. Use the returned food_id values in plans.",
				Parameters: schema(`{"type":"object","additionalProperties":false,"properties":{
 "query":{"type":"string","description":"name, local name or ingredient; empty for all"},
 "category":{"type":"string","enum":["rice_grains","tubers","swallows","legumes","fruits","vegetables","meat_poultry","eggs","fish_seafood","dairy","nuts_seeds","oils_fats","snacks","beverages","soups_stews","prepared_meals","breakfast","desserts"],"description":"top-level category; subcategories are included"},
 "meal_role":{"type":"string","enum":["base","protein","side","soup","snack","breakfast"]},
 "limit":{"type":"integer","minimum":1,"maximum":40}}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var a struct {
					Query    string `json:"query"`
					Category string `json:"category"`
					MealRole string `json:"meal_role"`
					Limit    int    `json:"limit"`
				}
				if err := decodeArgs(raw, &a); err != nil {
					return nil, err
				}
				if a.Limit <= 0 || a.Limit > 40 {
					a.Limit = 20
				}
				pc, err := d.Plans.PlanningContext(ctx, st.userID)
				if err != nil {
					return nil, err
				}
				q := strings.ToLower(strings.TrimSpace(a.Query))
				out := []compactFood{}
				for _, f := range pc.AllowedFoods {
					if a.Category != "" && f.Category != a.Category && f.RootCategory != a.Category {
						continue
					}
					if a.MealRole != "" && !slices.Contains(f.MealRoles, a.MealRole) {
						continue
					}
					hay := strings.ToLower(f.Name + " " + strings.Join(f.LocalNames, " ") + " " + strings.Join(f.Ingredients, " "))
					if q != "" && !strings.Contains(hay, q) {
						continue
					}
					out = append(out, compact(f))
					if len(out) == a.Limit {
						break
					}
				}
				return map[string]any{"foods": out, "note": "Foods excluded by the user's restrictions are never returned."}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "search_delivery_listings", Description: "Fetch meal ordering listings and direct order links from Chowdeck, Glovo, and Heyfood for a suggested meal.",
				Parameters: schema(`{"type":"object","required":["query"],"additionalProperties":false,"properties":{"query":{"type":"string","maxLength":80,"description":"meal or food name to search on Chowdeck, Glovo, and Heyfood"}}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var a struct {
					Query string `json:"query"`
				}
				if err := decodeArgs(raw, &a); err != nil {
					return nil, err
				}
				q := strings.TrimSpace(a.Query)
				if q == "" {
					return nil, errTool{"query is required"}
				}
				currency := "NGN"
				if p, err := d.Profiles.Get(ctx, st.userID); err == nil && p.Currency != "" {
					currency = p.Currency
				}
				var excluded []string
				if prefs, err := d.Prefs.Get(ctx, st.userID); err == nil {
					for _, ex := range prefs.ExcludedIngredients {
						if s := strings.ToLower(strings.TrimSpace(ex)); s != "" {
							excluded = append(excluded, s)
						}
					}
				}
				client := d.Delivery
				if client == nil {
					client = delivery.New(delivery.Config{})
				}
				platforms := client.Search(ctx, q, currency)
				for i := range platforms {
					filtered := make([]delivery.Listing, 0, len(platforms[i].Items))
					for _, it := range platforms[i].Items {
						low := strings.ToLower(it.Name)
						if slices.ContainsFunc(excluded, func(ex string) bool { return strings.Contains(low, ex) }) {
							continue
						}
						filtered = append(filtered, it)
					}
					platforms[i].Items = filtered
				}
				return map[string]any{"query": q, "platforms": platforms}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "get_food_nutrition", Description: "Catalogue nutrition for a food, optionally for a portion in grams, and whether it suits the user.",
				Parameters: schema(`{"type":"object","required":["food_id"],"additionalProperties":false,"properties":{"food_id":{"type":"string"},"grams":{"type":"number","minimum":1,"maximum":2000}}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var a struct {
					FoodID uuid.UUID `json:"food_id"`
					Grams  float64   `json:"grams"`
				}
				if err := decodeArgs(raw, &a); err != nil {
					return nil, err
				}
				f, err := d.Q.GetFood(ctx, a.FoodID)
				if err != nil {
					return nil, errTool{"unknown food_id"}
				}
				pc, err := d.Plans.PlanningContext(ctx, st.userID)
				if err != nil {
					return nil, err
				}
				if a.Grams == 0 {
					a.Grams = f.ServingSizeG
				}
				st.attach.FoodIDs = appendUnique(st.attach.FoodIDs, f.ID)
				suit := "suitable"
				if v := pc.Restrictions.Violation(f); v != "" {
					suit = "NOT suitable: " + v
				}
				return map[string]any{"food": compact(f), "grams": a.Grams, "macros": nutrition.ForGrams(foods.Per100Macros(f), a.Grams).Rounded(),
					"suitability": suit, "source": f.SourceName}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "calculate_nutrition", Description: "Total calories and macros for foods and portions, computed from the catalogue. Always use this instead of estimating numbers yourself.",
				Parameters: schema(`{"type":"object","required":["items"],"additionalProperties":false,"properties":{"items":{"type":"array","minItems":1,"maxItems":20,"items":{"type":"object","required":["food_id","grams"],"additionalProperties":false,"properties":{"food_id":{"type":"string"},"grams":{"type":"number","minimum":1,"maximum":2000}}}}}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var a struct {
					Items []mealplans.ProposalItem `json:"items"`
				}
				if err := decodeArgs(raw, &a); err != nil {
					return nil, err
				}
				var total nutrition.Macros
				lines := []map[string]any{}
				for _, it := range a.Items {
					f, err := d.Q.GetFood(ctx, it.FoodID)
					if err != nil {
						return nil, errTool{fmt.Sprintf("unknown food_id %s", it.FoodID)}
					}
					m := nutrition.ForGrams(foods.Per100Macros(f), it.Grams)
					total = total.Add(m)
					lines = append(lines, map[string]any{"name": f.Name, "grams": it.Grams, "macros": m.Rounded()})
				}
				return map[string]any{"items": lines, "total": total.Rounded()}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "validate_meal_plan", Description: "Check one of the user's meal plans against their current restrictions, targets and budget.",
				Parameters: schema(`{"type":"object","required":["plan_id"],"additionalProperties":false,"properties":{"plan_id":{"type":"string"}}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var a struct {
					PlanID uuid.UUID `json:"plan_id"`
				}
				if err := decodeArgs(raw, &a); err != nil {
					return nil, err
				}
				return d.Plans.Validate(ctx, st.userID, a.PlanID)
			},
		},
		{
			Def: openai.ToolDef{Name: "exclude_food", Description: "Add an ingredient to the user's exclusions. Only call when the user explicitly asks to avoid something. Existing plans are flagged for revalidation.",
				Parameters: schema(`{"type":"object","required":["ingredient"],"additionalProperties":false,"properties":{"ingredient":{"type":"string","maxLength":40}}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var a struct {
					Ingredient string `json:"ingredient"`
				}
				if err := decodeArgs(raw, &a); err != nil {
					return nil, err
				}
				if strings.TrimSpace(a.Ingredient) == "" {
					return nil, errTool{"ingredient is required"}
				}
				res, err := d.Prefs.AddExclusion(ctx, st.userID, a.Ingredient)
				if err != nil {
					return nil, err
				}
				return map[string]any{"excluded_ingredients": res.Preferences.ExcludedIngredients, "plans_flagged_for_revalidation": len(res.PlansFlagged)}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "generate_meal_plan", Description: "Create a DRAFT meal plan from your proposal. Use only food_id values from search_food_database. Provide one meal per enabled meal slot per day (1 day for daily, 7 days for weekly and monthly; monthly repeats the 7 days). Portions are rescaled to the user's targets and the plan is validated; fix any problems returned. The user must review and activate the plan in the app; you cannot activate it.",
				Parameters: schema(`{"type":"object","required":["period","start_date","days"],"additionalProperties":false,"properties":{
 "period":{"type":"string","enum":["daily","weekly","monthly"]},"start_date":{"type":"string","description":"YYYY-MM-DD"},
 "days":{"type":"array","minItems":1,"maxItems":7,"items":{"type":"object","required":["meals"],"additionalProperties":false,"properties":{"meals":{"type":"array","items":` + proposalMealSchema + `}}}}}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var p mealplans.MealPlanProposal
				if err := decodeArgs(raw, &p); err != nil {
					return nil, err
				}
				if err := d.planEntitlement(ctx, st.userID); err != nil {
					return nil, err
				}
				plan, err := d.Plans.CreateFromProposal(ctx, st.userID, p)
				var pe *mealplans.ProposalError
				if errors.As(err, &pe) {
					st.generateFailure++
					if st.generateFailure > 2 {
						return nil, errTool{"The plan still has problems after several attempts. Stop and tell the user you could not build a valid plan; suggest the rule-based planner in My Plan."}
					}
					return nil, errTool{"Fix these problems and call generate_meal_plan again: " + strings.Join(pe.Problems, "; ")}
				}
				if err != nil {
					return nil, err
				}
				st.attach.MealPlanID = &plan.ID
				if st.proposal != nil {
					st.proposal(plan.ID)
				}
				return map[string]any{"plan_id": plan.ID, "status": plan.Status, "title": plan.Title, "validation": plan.Validation,
					"next_step": "Tell the user the draft is ready in My Plan for them to review, accept or replace meals, and activate. Do not say it is active."}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "replace_meal", Description: "Replace one meal in a DRAFT plan with your proposed meal (catalogue food_ids only). Active plans cannot be changed by you; tell the user to use Replace in the app.",
				Parameters: schema(`{"type":"object","required":["plan_id","meal_id","meal"],"additionalProperties":false,"properties":{"plan_id":{"type":"string"},"meal_id":{"type":"string"},"meal":` + proposalMealSchema + `}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var a struct {
					PlanID uuid.UUID              `json:"plan_id"`
					MealID uuid.UUID              `json:"meal_id"`
					Meal   mealplans.ProposalMeal `json:"meal"`
				}
				if err := decodeArgs(raw, &a); err != nil {
					return nil, err
				}
				if err := d.planEntitlement(ctx, st.userID); err != nil {
					return nil, err
				}
				m, err := d.Plans.ReplaceWithProposal(ctx, st.userID, a.PlanID, a.MealID, a.Meal)
				var pe *mealplans.ProposalError
				if errors.As(err, &pe) {
					return nil, errTool{"Fix these problems: " + strings.Join(pe.Problems, "; ")}
				}
				if err != nil {
					return nil, err
				}
				st.attach.MealIDs = appendUnique(st.attach.MealIDs, m.ID)
				return map[string]any{"meal": m, "review_status": m.ReviewStatus}, nil
			},
		},
		{
			Def: openai.ToolDef{Name: "update_meal_schedule", Description: "Change meal times or turn meal slots on/off. Only call when the user asks. Future planned meals move to the new times.",
				Parameters: schema(`{"type":"object","required":["changes"],"additionalProperties":false,"properties":{"changes":{"type":"array","minItems":1,"items":{"type":"object","required":["slot"],"additionalProperties":false,"properties":{
 "slot":{"type":"string","enum":["breakfast","morning_snack","lunch","afternoon_snack","dinner"]},"time":{"type":"string","description":"HH:MM 24h"},"enabled":{"type":"boolean"}}}}}}`)},
			Run: func(ctx context.Context, d Deps, st *turnState, raw json.RawMessage) (any, error) {
				var a struct {
					Changes []struct {
						Slot    string  `json:"slot"`
						Time    *string `json:"time"`
						Enabled *bool   `json:"enabled"`
					} `json:"changes"`
				}
				if err := decodeArgs(raw, &a); err != nil {
					return nil, err
				}
				cur, err := d.Plans.GetSchedule(ctx, d.Profiles, st.userID)
				if err != nil {
					return nil, err
				}
				slots := slices.Clone(cur.Slots)
				for _, c := range a.Changes {
					i := slices.IndexFunc(slots, func(s profiles.MealSlotConfig) bool { return s.Slot == c.Slot })
					if i < 0 {
						return nil, errTool{"unknown slot " + c.Slot}
					}
					if c.Time != nil {
						slots[i].Time = *c.Time
					}
					if c.Enabled != nil {
						slots[i].Enabled = *c.Enabled
					}
				}
				res, err := d.Plans.PutSchedule(ctx, d.Profiles, st.userID, mealplans.Schedule{Slots: slots})
				if e := httpx.AsError(err); err != nil && e.Code == httpx.CodeValidation {
					return nil, errTool{fmt.Sprintf("invalid schedule: %v", e.Details)}
				}
				return res, err
			},
		},
	}
	m := map[string]Tool{}
	for _, t := range tools {
		m[t.Def.Name] = t
	}
	return m
}

func appendUnique(s []uuid.UUID, id uuid.UUID) []uuid.UUID {
	if slices.Contains(s, id) {
		return s
	}
	return append(s, id)
}

// ToolNames lists the registered tools in a stable order.
func ToolNames() []string {
	var out []string
	for n := range registry() {
		out = append(out, n)
	}
	slices.Sort(out)
	return out
}
