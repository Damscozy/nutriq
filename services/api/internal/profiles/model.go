// Package profiles owns the user's personal profile, body metrics, schedule slots and nutrition targets.
package profiles

import (
	"encoding/json"
	"regexp"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
)

type MealSlotConfig struct {
	Slot    string `json:"slot"`
	Label   string `json:"label"`
	Time    string `json:"time"`
	Enabled bool   `json:"enabled"`
}

// Profile is the contract shape. Dates are YYYY-MM-DD strings.
type Profile struct {
	FirstName           string           `json:"first_name"`
	DateOfBirth         *string          `json:"date_of_birth"`
	Gender              *string          `json:"gender"`
	CountryCode         string           `json:"country_code"`
	HeightCm            *float64         `json:"height_cm"`
	WeightKg            *float64         `json:"weight_kg"`
	TargetWeightKg      *float64         `json:"target_weight_kg"`
	UnitSystem          string           `json:"unit_system"`
	Goal                *string          `json:"goal"`
	DietType            *string          `json:"diet_type"`
	DietTypeOther       *string          `json:"diet_type_other"`
	ActivityLevel       *string          `json:"activity_level"`
	ExerciseDaysPerWeek *int16           `json:"exercise_days_per_week"`
	WakeTime            *string          `json:"wake_time"`
	SleepTime           *string          `json:"sleep_time"`
	WorkRoutine         *string          `json:"work_routine"`
	MealFrequency       *int16           `json:"meal_frequency"`
	MealSlots           []MealSlotConfig `json:"meal_slots"`
	BudgetAmount        *float64         `json:"budget_amount"`
	BudgetPeriod        *string          `json:"budget_period"`
	Currency            string           `json:"currency"`
	Timezone            string           `json:"timezone"`
	Language            string           `json:"language"`
	Theme               string           `json:"theme"`
	HydrationTargetMl   *int32           `json:"hydration_target_ml"`
	UpdatedAt           time.Time        `json:"updated_at"`
}

func FromRow(p db.Profile) Profile {
	out := Profile{
		FirstName: p.FirstName, Gender: p.Gender, CountryCode: p.CountryCode, HeightCm: p.HeightCm, WeightKg: p.WeightKg,
		TargetWeightKg: p.TargetWeightKg, UnitSystem: p.UnitSystem, Goal: p.Goal, DietType: p.DietType,
		DietTypeOther: p.DietTypeOther, ActivityLevel: p.ActivityLevel, ExerciseDaysPerWeek: p.ExerciseDaysPerWeek,
		WakeTime: p.WakeTime, SleepTime: p.SleepTime, WorkRoutine: p.WorkRoutine, MealFrequency: p.MealFrequency,
		BudgetAmount: p.BudgetAmount, BudgetPeriod: p.BudgetPeriod, Currency: p.Currency, Timezone: p.Timezone,
		Language: p.Language, Theme: p.Theme, HydrationTargetMl: p.HydrationTargetMl, UpdatedAt: p.UpdatedAt.UTC(),
		MealSlots: []MealSlotConfig{},
	}
	if p.DateOfBirth != nil {
		s := p.DateOfBirth.Format("2006-01-02")
		out.DateOfBirth = &s
	}
	_ = json.Unmarshal(p.MealSlots, &out.MealSlots)
	return out
}

// Default returns a fresh profile for a user who has not onboarded yet.
func Default(firstName string) Profile {
	return Profile{FirstName: firstName, CountryCode: "NG", UnitSystem: "metric", Currency: "NGN",
		Timezone: "Africa/Lagos", Language: "en-NG", Theme: "system", MealSlots: DefaultSlots(3)}
}

// DefaultSlots returns sensible meal times for 3, 4 or 5 meals a day.
func DefaultSlots(n int) []MealSlotConfig {
	b := MealSlotConfig{"breakfast", "Breakfast", "08:00", true}
	ms := MealSlotConfig{"morning_snack", "Morning snack", "10:30", n >= 5}
	l := MealSlotConfig{"lunch", "Lunch", "13:00", true}
	as := MealSlotConfig{"afternoon_snack", "Afternoon snack", "16:00", n >= 4}
	d := MealSlotConfig{"dinner", "Dinner", "19:00", true}
	return []MealSlotConfig{b, ms, l, as, d}
}

var (
	reCountry  = regexp.MustCompile(`^[A-Z]{2}$`)
	reCurrency = regexp.MustCompile(`^[A-Z]{3}$`)
	reLang     = regexp.MustCompile(`^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$`)
)

var (
	genders    = set("female", "male", "other", "prefer_not_to_say")
	goals      = set("lose_weight", "gain_weight", "maintain_weight", "build_muscle", "improve_nutrition", "healthier_habits")
	diets      = set("omnivore", "vegetarian", "vegan", "pescatarian", "flexitarian", "other")
	activities = set("sedentary", "light", "moderate", "active", "very_active")
	routines   = set("office_day", "remote", "shift_work", "physical_labour", "student", "not_working")
	slots      = set("breakfast", "morning_snack", "lunch", "afternoon_snack", "dinner", "custom")
	units      = set("metric", "imperial")
	themes     = set("system", "light", "dark")
	periods    = set("daily", "weekly")
)

func set(v ...string) map[string]bool {
	m := map[string]bool{}
	for _, s := range v {
		m[s] = true
	}
	return m
}

func inSet(m map[string]bool, p *string) bool { return p == nil || m[*p] }

func between(p *float64, lo, hi float64) bool { return p == nil || (*p >= lo && *p <= hi) }

// Normalise trims free text in place.
func (p *Profile) Normalise() {
	p.FirstName = httpx.CleanText(p.FirstName, 60)
	if p.DietTypeOther != nil {
		s := httpx.CleanText(*p.DietTypeOther, 60)
		p.DietTypeOther = &s
	}
	for i := range p.MealSlots {
		p.MealSlots[i].Label = httpx.CleanText(p.MealSlots[i].Label, 40)
	}
	if p.HeightCm != nil {
		v := nutrition.Round1(*p.HeightCm)
		p.HeightCm = &v
	}
	if p.WeightKg != nil {
		v := nutrition.Round1(*p.WeightKg)
		p.WeightKg = &v
	}
	if p.TargetWeightKg != nil {
		v := nutrition.Round1(*p.TargetWeightKg)
		p.TargetWeightKg = &v
	}
}

// Validate checks every field and adds messages using contract field names. prefix is "" or "profile.".
func (p Profile) Validate(v *httpx.Validator, prefix string, now time.Time) {
	f := func(s string) string { return prefix + s }
	v.Check(p.FirstName != "", f("first_name"), "is required")
	if p.DateOfBirth != nil {
		d, ok := httpx.ParseDate(*p.DateOfBirth)
		v.Check(ok, f("date_of_birth"), "must be a date (YYYY-MM-DD)")
		if ok {
			age := now.Year() - d.Year()
			v.Check(age >= 13 && age <= 120, f("date_of_birth"), "age must be between 13 and 120")
		}
	}
	v.Check(inSet(genders, p.Gender), f("gender"), "is not a recognised option")
	v.Check(reCountry.MatchString(p.CountryCode), f("country_code"), "must be a 2-letter country code")
	v.Check(between(p.HeightCm, 50, 272), f("height_cm"), "must be between 50 and 272 cm")
	v.Check(between(p.WeightKg, 20, 400), f("weight_kg"), "must be between 20 and 400 kg")
	v.Check(between(p.TargetWeightKg, 20, 400), f("target_weight_kg"), "must be between 20 and 400 kg")
	v.Check(units[p.UnitSystem], f("unit_system"), "must be metric or imperial")
	v.Check(inSet(goals, p.Goal), f("goal"), "is not a recognised goal")
	v.Check(inSet(diets, p.DietType), f("diet_type"), "is not a recognised diet")
	v.Check(inSet(activities, p.ActivityLevel), f("activity_level"), "is not a recognised activity level")
	v.Check(inSet(routines, p.WorkRoutine), f("work_routine"), "is not a recognised routine")
	v.Check(p.ExerciseDaysPerWeek == nil || (*p.ExerciseDaysPerWeek >= 0 && *p.ExerciseDaysPerWeek <= 7), f("exercise_days_per_week"), "must be between 0 and 7")
	v.Check(p.WakeTime == nil || httpx.IsClock(*p.WakeTime), f("wake_time"), "must be HH:MM")
	v.Check(p.SleepTime == nil || httpx.IsClock(*p.SleepTime), f("sleep_time"), "must be HH:MM")
	v.Check(p.MealFrequency == nil || *p.MealFrequency == 3 || *p.MealFrequency == 4 || *p.MealFrequency == 5, f("meal_frequency"), "must be 3, 4, 5 or null for a custom schedule")
	ValidateSlots(v, f("meal_slots"), p.MealSlots)
	v.Check(p.BudgetAmount == nil || (*p.BudgetAmount > 0 && *p.BudgetAmount <= 1e9), f("budget_amount"), "must be a positive amount")
	v.Check(inSet(periods, p.BudgetPeriod), f("budget_period"), "must be daily or weekly")
	v.Check((p.BudgetAmount == nil) == (p.BudgetPeriod == nil), f("budget_period"), "must be set together with budget_amount")
	v.Check(reCurrency.MatchString(p.Currency), f("currency"), "must be a 3-letter currency code")
	_, tzErr := time.LoadLocation(p.Timezone)
	v.Check(p.Timezone != "" && tzErr == nil, f("timezone"), "must be an IANA timezone such as Africa/Lagos")
	v.Check(reLang.MatchString(p.Language), f("language"), "must be a language tag such as en-NG")
	v.Check(themes[p.Theme], f("theme"), "must be system, light or dark")
	v.Check(p.HydrationTargetMl == nil || (*p.HydrationTargetMl >= 500 && *p.HydrationTargetMl <= 6000), f("hydration_target_ml"), "must be between 500 and 6000 ml")
}

// ValidateSlots checks a meal schedule: 1-8 slots, each standard slot at most once, at least one enabled.
func ValidateSlots(v *httpx.Validator, field string, s []MealSlotConfig) {
	v.Check(len(s) >= 1 && len(s) <= 8, field, "must contain between 1 and 8 meals")
	seen := map[string]bool{}
	enabled := 0
	for _, m := range s {
		v.Check(slots[m.Slot], field, "contains an unknown meal slot")
		v.Check(httpx.IsClock(m.Time), field, "times must be HH:MM")
		v.Check(m.Label != "", field, "every meal needs a label")
		if m.Slot != "custom" {
			v.Check(!seen[m.Slot], field, "each standard meal can appear only once")
			seen[m.Slot] = true
		}
		if m.Enabled {
			enabled++
		}
	}
	v.Check(enabled > 0, field, "at least one meal must be enabled")
}

func (p Profile) ToParams(userID uuid.UUID) db.UpsertProfileParams {
	slotsJSON, _ := json.Marshal(p.MealSlots)
	out := db.UpsertProfileParams{
		UserID: userID, FirstName: p.FirstName, Gender: p.Gender, CountryCode: p.CountryCode, HeightCm: p.HeightCm,
		WeightKg: p.WeightKg, TargetWeightKg: p.TargetWeightKg, UnitSystem: p.UnitSystem, Goal: p.Goal,
		DietType: p.DietType, DietTypeOther: p.DietTypeOther, ActivityLevel: p.ActivityLevel,
		ExerciseDaysPerWeek: p.ExerciseDaysPerWeek, WakeTime: p.WakeTime, SleepTime: p.SleepTime,
		WorkRoutine: p.WorkRoutine, MealFrequency: p.MealFrequency, MealSlots: slotsJSON, BudgetAmount: p.BudgetAmount,
		BudgetPeriod: p.BudgetPeriod, Currency: p.Currency, Timezone: p.Timezone, Language: p.Language, Theme: p.Theme,
		HydrationTargetMl: p.HydrationTargetMl,
	}
	if p.DateOfBirth != nil {
		if d, ok := httpx.ParseDate(*p.DateOfBirth); ok {
			out.DateOfBirth = &d
		}
	}
	return out
}

// TargetsFor computes nutrition targets for a stored profile.
func TargetsFor(p db.Profile, now time.Time) nutrition.Targets {
	return nutrition.Calculate(nutrition.Inputs{
		DateOfBirth: p.DateOfBirth, Gender: p.Gender, HeightCm: p.HeightCm, WeightKg: p.WeightKg,
		ActivityLevel: p.ActivityLevel, Goal: p.Goal, HydrationTarget: p.HydrationTargetMl,
	}, now)
}
