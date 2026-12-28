package mealplans

import (
	"errors"
	"fmt"
	"math"
	"math/rand/v2"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/nutrition"
	"github.com/nutriq/backend/internal/profiles"
)

// The engine is deterministic for a given seed. It only composes meals from catalogue foods that pass the user's
// restrictions and sizes portions from catalogue nutrition data; it never invents foods or nutrient values.

const (
	minPortionG = 20
	maxPortionG = 600
)

// ErrNotEnoughFoods means the user's restrictions leave too few catalogue foods to build a meal.
var ErrNotEnoughFoods = errors.New("not enough foods match the restrictions")

type SlotTarget struct {
	Slot     profiles.MealSlotConfig
	Calories float64
	ProteinG float64
}

type PlannedItem struct {
	Food  db.Food
	Grams float64
}

type PlannedMeal struct {
	Date        time.Time
	Slot        profiles.MealSlotConfig
	Name        string
	Description string
	Reason      string
	Items       []PlannedItem
	// Optional, set for AI meals only (the engine does not invent recipes).
	Instructions []string
	PrepMinutes  *int32
}

func (m PlannedMeal) Totals() nutrition.Macros {
	var t nutrition.Macros
	for _, it := range m.Items {
		t = t.Add(nutrition.ForGrams(foods.Per100Macros(it.Food), it.Grams))
	}
	return t
}

// Budget is a per-day food budget in Currency (weekly budgets are divided by 7).
type Budget struct {
	Daily    float64
	Currency string
}

type Engine struct {
	Foods   []db.Food // already filtered by restrictions
	R       Restrictions
	Targets nutrition.Targets
	Budget  *Budget
	Rand    *rand.Rand
}

var slotWeight = map[string]float64{
	"breakfast": 0.25, "morning_snack": 0.08, "lunch": 0.35, "afternoon_snack": 0.08, "dinner": 0.30, "custom": 0.15,
}

// SlotTargets splits the daily targets across the enabled meal slots.
func SlotTargets(slots []profiles.MealSlotConfig, t nutrition.Targets) []SlotTarget {
	var enabled []profiles.MealSlotConfig
	total := 0.0
	for _, s := range slots {
		if s.Enabled {
			enabled = append(enabled, s)
			total += slotWeight[s.Slot]
		}
	}
	out := make([]SlotTarget, 0, len(enabled))
	for _, s := range enabled {
		share := slotWeight[s.Slot] / total
		out = append(out, SlotTarget{Slot: s, Calories: t.Calories * share, ProteinG: t.ProteinG * share})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Slot.Time < out[j].Slot.Time })
	return out
}

func slotKind(slot string) string {
	switch slot {
	case "breakfast":
		return "breakfast"
	case "morning_snack", "afternoon_snack":
		return "snack"
	}
	return "main"
}

// Plan builds meals for each date. Plans longer than 7 days repeat a 7-day rotation.
func (e *Engine) Plan(dates []time.Time, slots []profiles.MealSlotConfig) ([]PlannedMeal, error) {
	targets := SlotTargets(slots, e.Targets)
	if len(targets) == 0 {
		return nil, errors.New("no enabled meal slots")
	}
	var out []PlannedMeal
	recent := []map[uuid.UUID]bool{} // foods used per day, most recent last
	for i, d := range dates {
		if i >= 7 {
			for _, m := range out[(i-7)*len(targets) : (i-6)*len(targets)] {
				cp := m
				cp.Date = d
				cp.Items = slices.Clone(m.Items)
				out = append(out, cp)
			}
			continue
		}
		avoid := map[uuid.UUID]bool{}
		for _, day := range recent[max(0, len(recent)-2):] {
			for id := range day {
				avoid[id] = true
			}
		}
		used := map[uuid.UUID]bool{}
		for _, st := range targets {
			m, err := e.Meal(st, avoid)
			if err != nil {
				return nil, err
			}
			m.Date = d
			for _, it := range m.Items {
				used[it.Food.ID] = true
				avoid[it.Food.ID] = true // do not repeat a food within the same day either
			}
			out = append(out, m)
		}
		recent = append(recent, used)
	}
	return out, nil
}

type component struct {
	food  db.Food
	share float64
	role  string // base | protein | side | soup | snack
}

// Meal composes one meal for a slot target, preferring foods not in `avoid`.
func (e *Engine) Meal(st SlotTarget, avoid map[uuid.UUID]bool) (PlannedMeal, error) {
	var comps []component
	pick := func(pool []db.Food, exclude ...db.Food) (db.Food, bool) {
		return e.choose(pool, avoid, exclude)
	}
	switch slotKind(st.Slot.Slot) {
	case "snack":
		pool := e.pool(func(f db.Food) bool { return has(f, "snack") })
		a, ok := pick(pool)
		if !ok {
			return PlannedMeal{}, fmt.Errorf("%w: snack", ErrNotEnoughFoods)
		}
		comps = append(comps, component{a, 1, "snack"})
		if st.Calories > 250 {
			if b, ok := pick(pool, a); ok {
				comps = []component{{a, 0.6, "snack"}, {b, 0.4, "snack"}}
			}
		}
	case "breakfast":
		carbs := e.pool(func(f db.Food) bool {
			return has(f, "breakfast") && !isDairyOrEgg(f) && !has(f, "protein")
		})
		prots := e.pool(func(f db.Food) bool {
			return (has(f, "breakfast") && has(f, "protein")) || (has(f, "breakfast") && isDairyOrEgg(f))
		})
		c, okC := pick(carbs)
		p, okP := pick(prots)
		switch {
		case okC && okP:
			comps = []component{{c, 0.55, "base"}, {p, 0.45, "protein"}}
		case okC:
			comps = []component{{c, 1, "base"}}
		case okP:
			comps = []component{{p, 1, "protein"}}
		default:
			// No breakfast-style foods left: fall back to a main-style meal in the breakfast slot.
			m, err := e.Meal(SlotTarget{Slot: profiles.MealSlotConfig{Slot: "lunch", Label: st.Slot.Label, Time: st.Slot.Time}, Calories: st.Calories, ProteinG: st.ProteinG}, avoid)
			m.Slot = st.Slot
			return m, err
		}
	default:
		soups := e.pool(func(f db.Food) bool { return has(f, "soup") })
		bases := e.pool(func(f db.Food) bool {
			return has(f, "base") && (len(soups) > 0 || f.Category != "swallows")
		})
		base, ok := pick(bases)
		if !ok {
			return PlannedMeal{}, fmt.Errorf("%w: main dish", ErrNotEnoughFoods)
		}
		protPool := e.pool(func(f db.Food) bool {
			if !has(f, "protein") {
				return false
			}
			if base.Category == "swallows" && f.Category == "soups_stews" {
				return false // the soup is already the stew component
			}
			return !(base.RootCategory == "legumes" && f.RootCategory == "legumes")
		})
		if base.Category == "swallows" {
			soup, _ := pick(soups, base)
			comps = []component{{base, 0.45, "base"}, {soup, 0.30, "soup"}}
			if p, ok := pick(protPool, base, soup); ok {
				comps = append(comps, component{p, 0.25, "protein"})
			} else {
				comps[0].share, comps[1].share = 0.55, 0.45
			}
			break
		}
		comps = []component{{base, 0.5, "base"}}
		p, okP := pick(protPool, base)
		if okP {
			comps = append(comps, component{p, 0.3, "protein"})
		}
		sides := e.pool(func(f db.Food) bool { return has(f, "side") && !isStarch(f) })
		exclude := []db.Food{base}
		if okP {
			exclude = append(exclude, p)
		}
		if s, ok := pick(sides, exclude...); ok {
			comps = append(comps, component{s, 0.2, "side"})
		}
		// Re-normalise shares when a component was unavailable.
		sum := 0.0
		for _, c := range comps {
			sum += c.share
		}
		for i := range comps {
			comps[i].share /= sum
		}
	}
	items := e.portion(comps, st)
	m := PlannedMeal{Slot: st.Slot, Items: items}
	m.Name = mealName(items)
	m.Description = mealDescription(items)
	m.Reason = e.reason(m, st)
	return m, nil
}

// portion sizes each component to its share of the slot calories, then corrects the total and protein.
func (e *Engine) portion(comps []component, st SlotTarget) []PlannedItem {
	grams := make([]float64, len(comps))
	for i, c := range comps {
		grams[i] = clampComp(c, st.Calories*c.share/density(c.food))
	}
	kcal := func() float64 {
		t := 0.0
		for i, c := range comps {
			t += grams[i] * density(c.food)
		}
		return t
	}
	adjust := func(role string, deltaKcal float64) float64 {
		for i, c := range comps {
			if c.role != role || deltaKcal == 0 {
				continue
			}
			before := grams[i]
			grams[i] = clampComp(c, grams[i]+deltaKcal/density(c.food))
			deltaKcal -= (grams[i] - before) * density(c.food)
		}
		return deltaKcal
	}
	// Protein: top up the protein component if the meal falls short of its share.
	if st.ProteinG > 0 {
		prot := 0.0
		for i, c := range comps {
			prot += grams[i] * c.food.Protein100g / 100
		}
		for i, c := range comps {
			if c.role == "protein" && prot < 0.9*st.ProteinG && c.food.Protein100g > 0 {
				add := (st.ProteinG - prot) / (c.food.Protein100g / 100)
				before := grams[i]
				grams[i] = clampComp(c, grams[i]+add)
				prot += (grams[i] - before) * c.food.Protein100g / 100
			}
		}
	}
	// Calories: correct the remaining gap through the base, then the other components.
	diff := st.Calories - kcal()
	for _, role := range []string{"base", "soup", "side", "snack", "protein"} {
		diff = adjust(role, diff)
	}
	out := make([]PlannedItem, len(comps))
	for i, c := range comps {
		out[i] = PlannedItem{Food: c.food, Grams: roundTo5(grams[i])}
	}
	return out
}

func density(f db.Food) float64 { return math.Max(f.Kcal100g, 1) / 100 }

func maxGrams(f db.Food) float64 {
	return math.Min(maxPortionG, math.Max(3*f.ServingSizeG, 150))
}

func clampGrams(f db.Food, g float64) float64 {
	return math.Max(minPortionG, math.Min(maxGrams(f), g))
}

// clampComp keeps side dishes to a modest portion so the base carries the calories.
func clampComp(c component, g float64) float64 {
	g = clampGrams(c.food, g)
	if c.role == "side" {
		g = math.Min(g, math.Max(2*c.food.ServingSizeG, 100))
		g = math.Min(g, 250)
	}
	return g
}

func roundTo5(g float64) float64 { return math.Max(minPortionG, math.Round(g/5)*5) }

// choose picks a food at random, weighted towards favourites, variety and (when a budget is set) value for money.
func (e *Engine) choose(pool []db.Food, avoid map[uuid.UUID]bool, exclude []db.Food) (db.Food, bool) {
	cands := filter(pool, func(f db.Food) bool {
		return !slices.ContainsFunc(exclude, func(x db.Food) bool { return x.ID == f.ID })
	})
	if len(cands) == 0 {
		return db.Food{}, false
	}
	var costs []float64
	if e.Budget != nil {
		for _, f := range cands {
			if c, ok := costPer100kcal(f, e.Budget.Currency); ok {
				costs = append(costs, c)
			}
		}
		sort.Float64s(costs)
	}
	weights := make([]float64, len(cands))
	total := 0.0
	for i, f := range cands {
		w := 1.0
		if e.R.Favourites[f.ID] {
			w *= 3
		}
		if avoid[f.ID] {
			w *= 0.1
		}
		if len(costs) > 0 {
			if c, ok := costPer100kcal(f, e.Budget.Currency); ok && c > 0 {
				w *= math.Max(0.3, math.Min(3, costs[len(costs)/2]/c))
			}
		}
		weights[i] = w
		total += w
	}
	r := e.Rand.Float64() * total
	for i, w := range weights {
		if r < w {
			return cands[i], true
		}
		r -= w
	}
	return cands[len(cands)-1], true
}

func costPer100kcal(f db.Food, currency string) (float64, bool) {
	if f.PriceCurrency == nil || *f.PriceCurrency != currency || f.Kcal100g <= 0 {
		return 0, false
	}
	p := foods.PriceFor(f, 100)
	if p == nil {
		return 0, false
	}
	return *p / f.Kcal100g * 100, true
}

func (e *Engine) pool(keep func(db.Food) bool) []db.Food { return filter(e.Foods, keep) }

func filter(in []db.Food, keep func(db.Food) bool) []db.Food {
	var out []db.Food
	for _, f := range in {
		if keep(f) {
			out = append(out, f)
		}
	}
	return out
}

func has(f db.Food, role string) bool { return slices.Contains(f.MealRoles, role) }

func lowerFirst(s string) string {
	if len(s) > 1 && s[1] >= 'a' && s[1] <= 'z' {
		return strings.ToLower(s[:1]) + s[1:]
	}
	return s
}

func mealName(items []PlannedItem) string {
	names := make([]string, len(items))
	for i, it := range items {
		names[i] = it.Food.Name
		if i > 0 {
			names[i] = lowerFirst(names[i])
		}
	}
	switch len(names) {
	case 1:
		return names[0]
	case 2:
		return names[0] + " with " + names[1]
	}
	return names[0] + " with " + strings.Join(names[1:len(names)-1], ", ") + " and " + names[len(names)-1]
}

func mealDescription(items []PlannedItem) string {
	parts := make([]string, len(items))
	for i, it := range items {
		parts[i] = fmt.Sprintf("%g g %s", it.Grams, lowerFirst(it.Food.Name))
	}
	return strings.Join(parts, ", ") + "."
}

// HouseholdMeasure expresses grams in catalogue servings, e.g. "≈ 1.5 × 1 cup cooked".
func HouseholdMeasure(f db.Food, grams float64) *string {
	if f.ServingSizeG <= 0 || f.ServingDescription == "" {
		return nil
	}
	n := math.Round(grams/f.ServingSizeG*2) / 2
	if n < 0.5 {
		n = 0.5
	}
	s := fmt.Sprintf("≈ %s × %s", strings.TrimSuffix(fmt.Sprintf("%.1f", n), ".0"), f.ServingDescription)
	return &s
}

func (e *Engine) reason(m PlannedMeal, st SlotTarget) string {
	t := m.Totals()
	parts := []string{fmt.Sprintf("About %d kcal and %d g protein, sized for your %s share of %d kcal.",
		int(math.Round(t.Calories)), int(math.Round(t.ProteinG)), strings.ToLower(st.Slot.Label), int(math.Round(st.Calories)))}
	if e.R.DietLabel != "" {
		parts = append(parts, fmt.Sprintf("Suitable for your %s diet.", e.R.DietLabel))
	}
	if len(e.R.Allergens) > 0 || len(e.R.Terms) > 0 {
		parts = append(parts, "Avoids your listed allergies, intolerances and exclusions.")
	}
	for _, it := range m.Items {
		if e.R.Favourites[it.Food.ID] {
			parts = append(parts, fmt.Sprintf("Includes a favourite: %s.", it.Food.Name))
			break
		}
	}
	return strings.Join(parts, " ")
}

func isDairyOrEgg(f db.Food) bool { return f.RootCategory == "dairy" || f.RootCategory == "eggs" }

// isStarch is true for the starchy staples (rice, grains, tubers and swallows, including their subcategories).
func isStarch(f db.Food) bool {
	return f.RootCategory == "rice_grains" || f.RootCategory == "tubers"
}
