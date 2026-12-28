package mealplans

import (
	"fmt"
	"math"
	"sort"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/nutrition"
)

type Issue struct {
	Severity string     `json:"severity"` // error | warning
	Code     string     `json:"code"`
	Message  string     `json:"message"`
	MealID   *uuid.UUID `json:"meal_id"`
	Date     *string    `json:"date"`
}

type Validation struct {
	Valid     bool      `json:"valid"`
	CheckedAt time.Time `json:"checked_at"`
	Issues    []Issue   `json:"issues"`
}

// Tolerances. Calorie deviation beyond ±15 % of the daily target is an error; protein below 80 % a warning.
const (
	calorieTolerance = 0.15
	proteinFloor     = 0.80
)

// ValidationInput is everything the validator needs; it performs no I/O.
type ValidationInput struct {
	Meals   []db.Meal
	Items   map[uuid.UUID][]db.MealItem // by meal id
	Foods   map[uuid.UUID]db.Food
	R       Restrictions
	Targets nutrition.Targets
	Budget  *Budget
	Now     time.Time
}

// Validate checks a plan against the user's current restrictions, nutrition targets and budget.
func Validate(in ValidationInput) Validation {
	v := Validation{CheckedAt: in.Now.UTC(), Issues: []Issue{}}
	add := func(sev, code, msg string, mealID *uuid.UUID, date *string) {
		v.Issues = append(v.Issues, Issue{Severity: sev, Code: code, Message: msg, MealID: mealID, Date: date})
	}
	type day struct {
		totals nutrition.Macros
		cost   float64
	}
	days := map[string]*day{}
	var order []string
	unverified := map[uuid.UUID]bool{}
	nameCount := map[string]int{}
	if len(in.Meals) == 0 {
		add("error", "EMPTY_PLAN", "This plan has no meals.", nil, nil)
	}
	for _, m := range in.Meals {
		id := m.ID
		date := m.Date.Format(time.DateOnly)
		d, ok := days[date]
		if !ok {
			d = &day{}
			days[date] = d
			order = append(order, date)
		}
		items := in.Items[m.ID]
		if len(items) == 0 {
			add("error", "EMPTY_MEAL", fmt.Sprintf("%s has no foods.", m.Name), &id, &date)
		}
		nameCount[m.Name]++
		for _, it := range items {
			f, ok := in.Foods[it.FoodID]
			if !ok {
				add("error", "UNKNOWN_FOOD", fmt.Sprintf("%s contains a food that is no longer in the catalogue.", m.Name), &id, &date)
				continue
			}
			if msg := in.R.Violation(f); msg != "" {
				add("error", "RESTRICTION_VIOLATION", msg+".", &id, &date)
			} else if in.R.Disliked[f.ID] {
				add("warning", "DISLIKED_FOOD", fmt.Sprintf("%s includes %s, which you marked as disliked.", m.Name, f.Name), &id, &date)
			}
			if f.VerificationStatus != "verified" {
				unverified[f.ID] = true
			}
			d.totals = d.totals.Add(nutrition.ForGrams(foods.Per100Macros(f), it.Grams))
			if in.Budget != nil && f.PriceCurrency != nil && *f.PriceCurrency == in.Budget.Currency {
				if p := foods.PriceFor(f, it.Grams); p != nil {
					d.cost += *p
				}
			}
		}
	}
	sort.Strings(order)
	for _, date := range order {
		date := date
		d := days[date]
		if in.Targets.Complete && in.Targets.Calories > 0 {
			dev := (d.totals.Calories - in.Targets.Calories) / in.Targets.Calories
			if math.Abs(dev) > calorieTolerance {
				add("error", "CALORIES_OUT_OF_RANGE", fmt.Sprintf("About %d kcal planned against a target of %d kcal (more than 15%% %s).",
					int(math.Round(d.totals.Calories)), int(math.Round(in.Targets.Calories)), map[bool]string{true: "over", false: "under"}[dev > 0]), nil, &date)
			}
			if in.Targets.ProteinG > 0 && d.totals.ProteinG < proteinFloor*in.Targets.ProteinG {
				add("warning", "LOW_PROTEIN", fmt.Sprintf("About %d g protein planned against a target of %d g.",
					int(math.Round(d.totals.ProteinG)), int(math.Round(in.Targets.ProteinG))), nil, &date)
			}
		}
		if in.Budget != nil && in.Budget.Daily > 0 && d.cost > in.Budget.Daily*1.05 {
			add("warning", "OVER_BUDGET", fmt.Sprintf("Estimated cost %s %.0f is above your daily budget of %s %.0f.",
				in.Budget.Currency, d.cost, in.Budget.Currency, in.Budget.Daily), nil, &date)
		}
	}
	for name, n := range nameCount {
		if len(order) >= 3 && n > (len(order)+1)/2 {
			add("warning", "REPETITIVE", fmt.Sprintf("%q appears %d times; consider replacing some for variety.", name, n), nil, nil)
		}
	}
	if len(unverified) > 0 {
		add("warning", "UNVERIFIED_NUTRITION", fmt.Sprintf("%d food(s) in this plan use nutrition values that have not been verified against a lab-analysed source yet.", len(unverified)), nil, nil)
	}
	v.Valid = true
	for _, is := range v.Issues {
		if is.Severity == "error" {
			v.Valid = false
		}
	}
	sort.SliceStable(v.Issues, func(i, j int) bool { return v.Issues[i].Severity == "error" && v.Issues[j].Severity != "error" })
	return v
}
