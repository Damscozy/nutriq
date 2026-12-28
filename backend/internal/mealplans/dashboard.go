package mealplans

import (
	"context"
	"encoding/json"
	"math"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
	"github.com/nutriq/backend/internal/profiles"
)

// ---------- Schedule ----------

type Schedule struct {
	Slots []profiles.MealSlotConfig `json:"slots"`
}

type ScheduleUpdate struct {
	Slots        []profiles.MealSlotConfig `json:"slots"`
	MealsUpdated int64                     `json:"meals_updated"`
}

func (s Service) GetSchedule(ctx context.Context, profilesSvc profiles.Service, userID uuid.UUID) (Schedule, error) {
	p, err := profilesSvc.Get(ctx, userID)
	if err != nil {
		return Schedule{}, err
	}
	return Schedule{Slots: p.MealSlots}, nil
}

// PutSchedule saves the meal slots on the profile and moves future planned meals of the active plan to the new times.
func (s Service) PutSchedule(ctx context.Context, profilesSvc profiles.Service, userID uuid.UUID, in Schedule) (ScheduleUpdate, error) {
	enabled := 0
	for _, sl := range in.Slots {
		if sl.Enabled {
			enabled++
		}
	}
	var freq *int
	if enabled >= 2 && enabled <= 5 {
		freq = &enabled
	}
	raw, _ := json.Marshal(map[string]any{"meal_slots": in.Slots, "meal_frequency": freq})
	res, err := profilesSvc.Apply(ctx, userID, []profiles.Update{{Section: profiles.SecMealRoutine, Raw: raw}}, profiles.SourceProfile, false)
	p := res.Profile
	if err != nil {
		if e := httpx.AsError(err); e.Details != nil {
			// Re-key profile field names to this endpoint's body.
			d := map[string]string{}
			for k, v := range e.Details {
				if k == "meal_slots" {
					k = "slots"
				}
				d[k] = v
			}
			return ScheduleUpdate{}, e.WithDetails(d)
		}
		return ScheduleUpdate{}, err
	}
	loc, _ := time.LoadLocation(p.Timezone)
	if loc == nil {
		loc = time.UTC
	}
	today := Today(s.now(), loc)
	var n int64
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		for _, slot := range p.MealSlots {
			if slot.Slot == "custom" || !slot.Enabled {
				continue
			}
			c, err := q.UpdateFutureMealTimes(ctx, db.UpdateFutureMealTimesParams{UserID: userID, Slot: slot.Slot,
				ScheduledTime: slot.Time, FromDate: today})
			if err != nil {
				return err
			}
			n += c
		}
		return nil
	})
	if err != nil {
		return ScheduleUpdate{}, err
	}
	return ScheduleUpdate{Slots: p.MealSlots, MealsUpdated: n}, nil
}

// ---------- Dashboard ----------

type DayCount struct {
	Date      string `json:"date"`
	Completed int32  `json:"completed"`
	Planned   int32  `json:"planned"`
}

type Dashboard struct {
	Date      string            `json:"date"`
	FirstName string            `json:"first_name"`
	Goal      *string           `json:"goal"`
	Targets   nutrition.Targets `json:"targets"`
	Consumed  nutrition.Macros  `json:"consumed"`
	NextMeal  *Meal             `json:"next_meal"`
	Meals     []Meal            `json:"meals"`
	Hydration struct {
		TargetMl int `json:"target_ml"`
		TotalMl  int `json:"total_ml"`
	} `json:"hydration"`
	Completion struct {
		Completed int `json:"completed"`
		Total     int `json:"total"`
	} `json:"completion"`
	Week struct {
		AdherenceRate float64    `json:"adherence_rate"`
		Days          []DayCount `json:"days"`
	} `json:"week"`
	ActivePlan *PlanSummary `json:"active_plan"`
	// FlaggedPlan is set when the active plan was suspended because restrictions changed (needs_revalidation).
	FlaggedPlan *PlanSummary `json:"flagged_plan"`
}

func (s Service) Dashboard(ctx context.Context, userID uuid.UUID, dateParam string) (Dashboard, error) {
	var user db.User
	var active, flagged db.MealPlan
	var hasActive, hasFlagged bool
	uc := userContext{Currency: "NGN", Loc: time.UTC}
	err := database.Together(s.Q,
		database.Into(&user, func() (db.User, error) { return s.Q.GetUserByID(ctx, userID) }),
		database.IntoFound(&uc.Profile, &uc.HasProfile, func() (db.Profile, error) { return s.Q.GetProfile(ctx, userID) }),
		database.IntoFound(&active, &hasActive, func() (db.MealPlan, error) { return s.Q.GetActiveMealPlan(ctx, userID) }),
		database.IntoFound(&flagged, &hasFlagged, func() (db.MealPlan, error) { return s.Q.GetFlaggedActivePlan(ctx, userID) }))
	if database.IsNotFound(err) {
		return Dashboard{}, httpx.ErrUnauthenticated
	}
	if err != nil {
		return Dashboard{}, err
	}
	now := s.now()
	uc.applyProfile(now)
	today := Today(now, uc.Loc)
	date := today
	if dateParam != "" {
		d, ok := httpx.ParseDate(dateParam)
		if !ok {
			return Dashboard{}, httpx.Validation(map[string]string{"date": "must be a date (YYYY-MM-DD)"})
		}
		date = d
	}
	out := Dashboard{Date: date.Format(time.DateOnly), FirstName: profiles.FirstNameOf(user.FullName), Goal: uc.Profile.Goal,
		Targets: uc.Targets, Meals: []Meal{}}
	if out.Targets.Notes == nil {
		out.Targets.Notes = []string{}
	}
	if hasActive {
		sum := Summary(active)
		out.ActivePlan = &sum
	}
	if hasFlagged {
		sum := Summary(flagged)
		out.FlaggedPlan = &sum
	}

	y, mo, d := date.Date()
	from := time.Date(y, mo, d, 0, 0, 0, 0, uc.Loc)
	var water int32
	var stats []db.MealStatsInRangeRow
	err = database.Together(s.Q,
		database.Into(&out.Meals, func() ([]Meal, error) { return s.MealsInRange(ctx, userID, date, date) }),
		// Hydration for the user's local day.
		database.Into(&water, func() (int32, error) {
			return s.Q.HydrationTotalBetween(ctx, db.HydrationTotalBetweenParams{UserID: userID, FromTs: from, ToTs: from.AddDate(0, 0, 1)})
		}),
		// Last 7 days ending on date.
		database.Into(&stats, func() ([]db.MealStatsInRangeRow, error) {
			return s.Q.MealStatsInRange(ctx, db.MealStatsInRangeParams{UserID: userID, FromDate: date.AddDate(0, 0, -6), ToDate: date})
		}))
	if err != nil {
		return Dashboard{}, err
	}
	out.Hydration.TotalMl, out.Hydration.TargetMl = int(water), uc.Targets.WaterMl

	var consumed nutrition.Macros
	localNow := now.In(uc.Loc).Format("15:04")
	for i, m := range out.Meals {
		out.Completion.Total++
		if m.Status == "completed" {
			out.Completion.Completed++
			consumed = consumed.Add(m.Totals)
		}
		if out.NextMeal == nil && m.Status == "planned" && (date.After(today) || (date.Equal(today) && m.ScheduledTime >= localNow)) {
			out.NextMeal = &out.Meals[i]
		}
	}
	out.Consumed = consumed.Rounded()

	byDate := map[string]db.MealStatsInRangeRow{}
	for _, r := range stats {
		byDate[r.Date.Format(time.DateOnly)] = r
	}
	var planned, completed int32
	out.Week.Days = []DayCount{}
	for i := 6; i >= 0; i-- {
		ds := date.AddDate(0, 0, -i).Format(time.DateOnly)
		r := byDate[ds]
		out.Week.Days = append(out.Week.Days, DayCount{Date: ds, Completed: r.Completed, Planned: r.Planned})
		planned += r.Planned
		completed += r.Completed
	}
	if planned > 0 {
		out.Week.AdherenceRate = math.Round(float64(completed)/float64(planned)*100) / 100
	}

	return out, nil
}
