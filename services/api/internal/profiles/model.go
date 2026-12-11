// Package profiles owns the user's personal nutrition profile: personal details, body measurements, goals,
// activity, food preferences, dietary restrictions, allergies, meal routine, budget and app settings.
//
// The profile is edited one section at a time (PATCH /profile/{section}, PUT /onboarding/step/{n}) or all at
// once (PUT /profile). Every section has its own allow-listed input struct, so a request can only touch the
// fields that belong to that section (no mass assignment).
package profiles

import (
	"encoding/json"
	"regexp"
	"slices"
	"strings"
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

// ---------- sections ----------

type Personal struct {
	FullName      string  `json:"full_name"`
	DateOfBirth   *string `json:"date_of_birth"`
	BiologicalSex *string `json:"biological_sex"`
	CountryCode   string  `json:"country_code"`
	Region        *string `json:"region"`
	Language      string  `json:"language"`
	WeightUnit    string  `json:"weight_unit"`
	HeightUnit    string  `json:"height_unit"`
}

// Measurements are always canonical (kg, cm). The app converts from the user's display units.
type Measurements struct {
	HeightCm       *float64 `json:"height_cm"`
	WeightKg       *float64 `json:"weight_kg"`
	TargetWeightKg *float64 `json:"target_weight_kg"`
}

type Goals struct {
	Goal            *string  `json:"goal"`
	SecondaryGoals  []string `json:"secondary_goals"`
	GoalDescription *string  `json:"goal_description"`
}

type Activity struct {
	ActivityLevel       *string `json:"activity_level"`
	ExerciseDaysPerWeek *int16  `json:"exercise_days_per_week"`
	WorkRoutine         *string `json:"work_routine"`
}

type FoodPreferences struct {
	FoodCategories      []string `json:"food_categories"`
	Cuisines            []string `json:"cuisines"`
	FoodPreferenceNotes *string  `json:"food_preference_notes"`
}

type DietaryRestriction struct {
	Restriction string  `json:"restriction"`
	Details     *string `json:"details"`
}

type DietaryRestrictions struct {
	DietaryRestrictions []DietaryRestriction `json:"dietary_restrictions"`
}

type Allergy struct {
	Allergen   string  `json:"allergen"`
	CustomName *string `json:"custom_name"`
	Severity   string  `json:"severity"`
	Notes      *string `json:"notes"`
}

// Allergies are high-priority restrictions. AllergyStatus is "unknown" until the user answers; an empty list
// with status "unknown" never means allergy-free.
type Allergies struct {
	AllergyStatus string    `json:"allergy_status"`
	Allergies     []Allergy `json:"allergies"`
}

type MealPreferences struct {
	Breakfast *string `json:"breakfast,omitempty"`
	Lunch     *string `json:"lunch,omitempty"`
	Dinner    *string `json:"dinner,omitempty"`
	Snacks    *string `json:"snacks,omitempty"`
}

type MealRoutine struct {
	MealFrequency   *int16           `json:"meal_frequency"`
	MealSlots       []MealSlotConfig `json:"meal_slots"`
	MealPreferences MealPreferences  `json:"meal_preferences"`
	WakeTime        *string          `json:"wake_time"`
	SleepTime       *string          `json:"sleep_time"`
	Timezone        string           `json:"timezone"`
}

// Budget is an estimate the user gives us; it guides suggestions and is never presented as a guaranteed price.
// A range stores budget_min_amount..budget_amount; a custom amount stores only budget_amount.
type Budget struct {
	BudgetPeriod    *string  `json:"budget_period"`
	BudgetAmount    *float64 `json:"budget_amount"`
	BudgetMinAmount *float64 `json:"budget_min_amount"`
	Currency        string   `json:"currency"`
}

type Settings struct {
	Theme             string `json:"theme"`
	HydrationTargetMl *int32 `json:"hydration_target_ml"`
	// VolumeUnit is display only: hydration is always stored in ml.
	VolumeUnit string `json:"volume_unit"`
	// DateFormat overrides the region's date format; nil means "use the region's".
	DateFormat *string `json:"date_format"`
}

// Profile is the contract shape returned by GET /profile: every section flattened into one object.
type Profile struct {
	Personal
	Measurements
	Goals
	Activity
	FoodPreferences
	DietaryRestrictions
	Allergies
	MealRoutine
	Budget
	Settings
	FirstName             string     `json:"first_name"`
	OnboardingCompletedAt *time.Time `json:"onboarding_completed_at"`
	UpdatedAt             time.Time  `json:"updated_at"`
}

// ---------- option sets ----------

var (
	reCountry  = regexp.MustCompile(`^[A-Z]{2}$`)
	reCurrency = regexp.MustCompile(`^[A-Z]{3}$`)
	reLang     = regexp.MustCompile(`^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$`)
)

// NigerianStates are ISO 3166-2:NG subdivision codes: 36 states plus the FCT.
var NigerianStates = []string{"AB", "AD", "AK", "AN", "BA", "BY", "BE", "BO", "CR", "DE", "EB", "ED", "EK", "EN", "FC",
	"GO", "IM", "JI", "KD", "KN", "KT", "KE", "KO", "KW", "LA", "NA", "NI", "OG", "ON", "OS", "OY", "PL", "RI", "SO",
	"TA", "YO", "ZA"}

var (
	sexes          = set("female", "male", "prefer_not_to_say")
	goals          = set("lose_weight", "gain_weight", "maintain_weight", "build_muscle", "healthier_habits", "improve_nutrition")
	secondaryGoals = set("meal_consistency", "more_fruit_veg", "more_protein", "hydration", "less_processed", "manage_spending", "healthier_habits")
	activities     = set("sedentary", "light", "moderate", "active", "very_active")
	routines       = set("office_day", "remote", "shift_work", "physical_labour", "student", "not_working")
	foodCategories = set("nigerian", "african", "continental", "vegetarian", "vegan", "seafood", "meat_poultry", "dairy", "fruits_vegetables", "grains_cereals")
	restrictions   = set("vegetarian", "vegan", "pescatarian", "halal", "gluten_free", "dairy_free", "low_sodium", "other")
	allergens      = set("peanut", "tree_nut", "milk", "egg", "fish", "shellfish", "soy", "wheat", "custom")
	severities     = set("unknown", "mild", "moderate", "severe")
	mealSizes      = set("skip", "light", "regular", "heavy")
	snackPrefs     = set("none", "one", "two", "flexible")
	slots          = set("breakfast", "morning_snack", "lunch", "afternoon_snack", "dinner", "custom")
	weightUnits    = set("kg", "lb")
	heightUnits    = set("cm", "ft_in")
	themes         = set("system", "light", "dark")
	periods        = set("daily", "weekly", "monthly")
	volumeUnits    = set("ml", "fl_oz")
	dateFormats    = set("DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "YYYY/MM/DD")
	ngStates       = set(NigerianStates...)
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

func cleanPtr(p *string, max int) *string {
	if p == nil {
		return nil
	}
	s := httpx.CleanText(*p, max)
	if s == "" {
		return nil
	}
	return &s
}

func round1(p *float64) *float64 {
	if p == nil {
		return nil
	}
	v := nutrition.Round1(*p)
	return &v
}

// FirstNameOf derives the short display name used in greetings and emails.
func FirstNameOf(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return full
}

// ---------- normalise + validate per section ----------

func (s *Personal) Normalise() {
	s.FullName = httpx.CleanText(s.FullName, 100)
	s.CountryCode = strings.ToUpper(strings.TrimSpace(s.CountryCode))
	s.Region = cleanPtr(s.Region, 60)
	if s.Region != nil && s.CountryCode == "NG" {
		up := strings.ToUpper(*s.Region)
		s.Region = &up
	}
}

func (s Personal) Validate(v *httpx.Validator, f func(string) string, now time.Time) {
	v.Check(s.FullName != "", f("full_name"), "is required")
	if s.DateOfBirth != nil {
		d, ok := httpx.ParseDate(*s.DateOfBirth)
		v.Check(ok, f("date_of_birth"), "must be a date (YYYY-MM-DD)")
		if ok {
			age := now.Year() - d.Year()
			if now.YearDay() < d.YearDay() {
				age--
			}
			v.Check(age >= 13 && age <= 120, f("date_of_birth"), "age must be between 13 and 120")
		}
	}
	v.Check(inSet(sexes, s.BiologicalSex), f("biological_sex"), "must be female, male or prefer_not_to_say")
	v.Check(reCountry.MatchString(s.CountryCode), f("country_code"), "must be a 2-letter country code")
	if s.CountryCode == "NG" && s.Region != nil {
		v.Check(ngStates[*s.Region], f("region"), "must be a Nigerian state code or FC (Abuja)")
	}
	v.Check(reLang.MatchString(s.Language), f("language"), "must be a language tag such as en-NG")
	v.Check(weightUnits[s.WeightUnit], f("weight_unit"), "must be kg or lb")
	v.Check(heightUnits[s.HeightUnit], f("height_unit"), "must be cm or ft_in")
}

func (s *Measurements) Normalise() {
	s.HeightCm, s.WeightKg, s.TargetWeightKg = round1(s.HeightCm), round1(s.WeightKg), round1(s.TargetWeightKg)
}

func (s Measurements) Validate(v *httpx.Validator, f func(string) string) {
	v.Check(between(s.HeightCm, 50, 272), f("height_cm"), "must be between 50 and 272 cm")
	v.Check(between(s.WeightKg, 20, 400), f("weight_kg"), "must be between 20 and 400 kg")
	v.Check(between(s.TargetWeightKg, 20, 400), f("target_weight_kg"), "must be between 20 and 400 kg")
}

func (s *Goals) Normalise() {
	s.SecondaryGoals = uniq(s.SecondaryGoals)
	s.GoalDescription = cleanPtr(s.GoalDescription, 280)
}

func (s Goals) Validate(v *httpx.Validator, f func(string) string) {
	v.Check(s.Goal != nil, f("goal"), "is required")
	v.Check(inSet(goals, s.Goal), f("goal"), "is not a recognised goal")
	for _, g := range s.SecondaryGoals {
		v.Check(secondaryGoals[g], f("secondary_goals"), "contains an unknown goal")
	}
}

func (s *Activity) Normalise() {}

func (s Activity) Validate(v *httpx.Validator, f func(string) string) {
	v.Check(s.ActivityLevel != nil, f("activity_level"), "is required")
	v.Check(inSet(activities, s.ActivityLevel), f("activity_level"), "is not a recognised activity level")
	v.Check(inSet(routines, s.WorkRoutine), f("work_routine"), "is not a recognised routine")
	v.Check(s.ExerciseDaysPerWeek == nil || (*s.ExerciseDaysPerWeek >= 0 && *s.ExerciseDaysPerWeek <= 7), f("exercise_days_per_week"), "must be between 0 and 7")
}

func (s *FoodPreferences) Normalise() {
	s.FoodCategories = uniq(s.FoodCategories)
	s.Cuisines = httpx.CleanTokens(s.Cuisines, 40, 20)
	s.FoodPreferenceNotes = cleanPtr(s.FoodPreferenceNotes, 500)
}

func (s FoodPreferences) Validate(v *httpx.Validator, f func(string) string) {
	for _, c := range s.FoodCategories {
		v.Check(foodCategories[c], f("food_categories"), "contains an unknown category")
	}
}

func (s *DietaryRestrictions) Normalise() {
	if s.DietaryRestrictions == nil {
		s.DietaryRestrictions = []DietaryRestriction{}
	}
	for i := range s.DietaryRestrictions {
		s.DietaryRestrictions[i].Details = cleanPtr(s.DietaryRestrictions[i].Details, 120)
	}
}

func (s DietaryRestrictions) Validate(v *httpx.Validator, f func(string) string) {
	v.Check(len(s.DietaryRestrictions) <= 8, f("dietary_restrictions"), "has too many entries")
	seen := map[string]bool{}
	for _, r := range s.DietaryRestrictions {
		v.Check(restrictions[r.Restriction], f("dietary_restrictions"), "contains an unknown restriction")
		v.Check(!seen[r.Restriction], f("dietary_restrictions"), "lists the same restriction twice")
		v.Check(r.Restriction != "other" || r.Details != nil, f("dietary_restrictions"), "describe your other restriction")
		seen[r.Restriction] = true
	}
}

// Codes returns the restriction codes.
func (s DietaryRestrictions) Codes() []string {
	out := make([]string, 0, len(s.DietaryRestrictions))
	for _, r := range s.DietaryRestrictions {
		out = append(out, r.Restriction)
	}
	return out
}

func (s *Allergies) Normalise() {
	if s.Allergies == nil {
		s.Allergies = []Allergy{}
	}
	for i := range s.Allergies {
		a := &s.Allergies[i]
		a.CustomName = cleanPtr(a.CustomName, 60)
		if a.CustomName != nil {
			lower := strings.ToLower(*a.CustomName)
			a.CustomName = &lower
		}
		a.Notes = cleanPtr(a.Notes, 300)
		if a.Severity == "" {
			a.Severity = "unknown"
		}
	}
}

func (s Allergies) Validate(v *httpx.Validator, f func(string) string) {
	switch s.AllergyStatus {
	case "none_known":
		v.Check(len(s.Allergies) == 0, f("allergies"), "must be empty when you have no known allergies")
	case "has_allergies":
		v.Check(len(s.Allergies) > 0, f("allergies"), "add at least one allergy")
	default:
		v.Add(f("allergy_status"), "must be none_known or has_allergies")
	}
	v.Check(len(s.Allergies) <= 30, f("allergies"), "has too many entries")
	seen := map[string]bool{}
	for _, a := range s.Allergies {
		v.Check(allergens[a.Allergen], f("allergies"), "contains an unknown allergen")
		v.Check((a.Allergen == "custom") == (a.CustomName != nil), f("allergies"), "custom allergens need a name, and only custom allergens may have one")
		v.Check(severities[a.Severity], f("allergies"), "severity must be unknown, mild, moderate or severe")
		key := a.Allergen
		if a.CustomName != nil {
			key += ":" + *a.CustomName
		}
		v.Check(!seen[key], f("allergies"), "lists the same allergen twice")
		seen[key] = true
	}
}

func (s *MealRoutine) Normalise() {
	if s.MealSlots == nil {
		s.MealSlots = []MealSlotConfig{}
	}
	for i := range s.MealSlots {
		s.MealSlots[i].Label = httpx.CleanText(s.MealSlots[i].Label, 40)
	}
}

func (s MealRoutine) Validate(v *httpx.Validator, f func(string) string) {
	v.Check(s.MealFrequency == nil || (*s.MealFrequency >= 2 && *s.MealFrequency <= 5), f("meal_frequency"), "must be 2, 3, 4, 5 or null for a custom schedule")
	ValidateSlots(v, f("meal_slots"), s.MealSlots)
	if s.MealFrequency != nil {
		v.Check(enabledCount(s.MealSlots) == int(*s.MealFrequency), f("meal_slots"), "the number of enabled meals must match meal_frequency")
	}
	mp := s.MealPreferences
	v.Check(inSet(mealSizes, mp.Breakfast) && inSet(mealSizes, mp.Lunch) && inSet(mealSizes, mp.Dinner), f("meal_preferences"), "meal sizes must be skip, light, regular or heavy")
	v.Check(inSet(snackPrefs, mp.Snacks), f("meal_preferences"), "snacks must be none, one, two or flexible")
	v.Check(s.WakeTime == nil || httpx.IsClock(*s.WakeTime), f("wake_time"), "must be HH:MM")
	v.Check(s.SleepTime == nil || httpx.IsClock(*s.SleepTime), f("sleep_time"), "must be HH:MM")
	_, tzErr := time.LoadLocation(s.Timezone)
	v.Check(s.Timezone != "" && tzErr == nil, f("timezone"), "must be an IANA timezone such as Africa/Lagos")
}

func (s *Budget) Normalise() {
	s.Currency = strings.ToUpper(strings.TrimSpace(s.Currency))
}

func (s Budget) Validate(v *httpx.Validator, f func(string) string) {
	v.Check(s.BudgetAmount == nil || (*s.BudgetAmount > 0 && *s.BudgetAmount <= 1e9), f("budget_amount"), "must be a positive amount")
	v.Check(s.BudgetMinAmount == nil || *s.BudgetMinAmount >= 0, f("budget_min_amount"), "cannot be negative")
	v.Check(s.BudgetMinAmount == nil || (s.BudgetAmount != nil && *s.BudgetMinAmount <= *s.BudgetAmount), f("budget_min_amount"), "must not exceed budget_amount")
	v.Check(inSet(periods, s.BudgetPeriod), f("budget_period"), "must be daily, weekly or monthly")
	v.Check((s.BudgetAmount == nil) == (s.BudgetPeriod == nil), f("budget_period"), "must be set together with budget_amount")
	v.Check(reCurrency.MatchString(s.Currency), f("currency"), "must be a 3-letter currency code")
}

func (s *Settings) Normalise() {
	if s.VolumeUnit == "" {
		s.VolumeUnit = "ml"
	}
	s.DateFormat = cleanPtr(s.DateFormat, 10)
}

func (s Settings) Validate(v *httpx.Validator, f func(string) string) {
	v.Check(themes[s.Theme], f("theme"), "must be system, light or dark")
	v.Check(s.HydrationTargetMl == nil || (*s.HydrationTargetMl >= 500 && *s.HydrationTargetMl <= 6000), f("hydration_target_ml"), "must be between 500 and 6000 ml")
	v.Check(volumeUnits[s.VolumeUnit], f("volume_unit"), "must be ml or fl_oz")
	v.Check(inSet(dateFormats, s.DateFormat), f("date_format"), "must be DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD or YYYY/MM/DD")
}

// ValidateSlots checks a meal schedule: 1-8 slots, each standard slot at most once, at least one enabled.
func ValidateSlots(v *httpx.Validator, field string, s []MealSlotConfig) {
	v.Check(len(s) >= 1 && len(s) <= 8, field, "must contain between 1 and 8 meals")
	seen := map[string]bool{}
	for _, m := range s {
		v.Check(slots[m.Slot], field, "contains an unknown meal slot")
		v.Check(httpx.IsClock(m.Time), field, "times must be HH:MM")
		v.Check(m.Label != "", field, "every meal needs a label")
		if m.Slot != "custom" {
			v.Check(!seen[m.Slot], field, "each standard meal can appear only once")
			seen[m.Slot] = true
		}
	}
	v.Check(enabledCount(s) > 0, field, "at least one meal must be enabled")
}

func enabledCount(s []MealSlotConfig) int {
	n := 0
	for _, m := range s {
		if m.Enabled {
			n++
		}
	}
	return n
}

func uniq(in []string) []string {
	out := []string{}
	for _, s := range in {
		s = strings.TrimSpace(s)
		if s != "" && !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	return out
}

// ---------- defaults + row mapping ----------

// Default returns a fresh profile for a user who has not onboarded yet (Nigeria, metric, NGN).
func Default(fullName string) Profile {
	return Profile{
		Personal:            Personal{FullName: fullName, CountryCode: "NG", Language: "en-NG", WeightUnit: "kg", HeightUnit: "cm"},
		Goals:               Goals{SecondaryGoals: []string{}},
		FoodPreferences:     FoodPreferences{FoodCategories: []string{}, Cuisines: []string{}},
		DietaryRestrictions: DietaryRestrictions{DietaryRestrictions: []DietaryRestriction{}},
		Allergies:           Allergies{AllergyStatus: "unknown", Allergies: []Allergy{}},
		MealRoutine:         MealRoutine{MealSlots: DefaultSlots(3), Timezone: "Africa/Lagos"},
		Budget:              Budget{Currency: "NGN"},
		Settings:            Settings{Theme: "system", VolumeUnit: "ml"},
		FirstName:           FirstNameOf(fullName),
	}
}

// DefaultSlots returns sensible meal times for 2 to 5 meals a day.
func DefaultSlots(n int) []MealSlotConfig {
	return []MealSlotConfig{
		{"breakfast", "Breakfast", "08:00", true},
		{"morning_snack", "Morning snack", "10:30", n >= 5},
		{"lunch", "Lunch", "13:00", n >= 3},
		{"afternoon_snack", "Afternoon snack", "16:00", n >= 4},
		{"dinner", "Dinner", "19:00", true},
	}
}

// FromRow maps the core profile row. Lists (restrictions, allergies, food preferences) are filled by the service.
func FromRow(p db.Profile, fullName string) Profile {
	out := Default(fullName)
	out.Personal = Personal{FullName: fullName, BiologicalSex: p.BiologicalSex, CountryCode: p.CountryCode, Region: p.Region,
		Language: p.Language, WeightUnit: p.WeightUnit, HeightUnit: p.HeightUnit}
	if p.DateOfBirth != nil {
		s := p.DateOfBirth.Format("2006-01-02")
		out.DateOfBirth = &s
	}
	out.Measurements = Measurements{HeightCm: p.HeightCm, WeightKg: p.WeightKg, TargetWeightKg: p.TargetWeightKg}
	out.Goals = Goals{Goal: p.Goal, SecondaryGoals: p.SecondaryGoals, GoalDescription: p.GoalDescription}
	out.Activity = Activity{ActivityLevel: p.ActivityLevel, ExerciseDaysPerWeek: p.ExerciseDaysPerWeek, WorkRoutine: p.WorkRoutine}
	out.FoodPreferenceNotes = p.FoodPreferenceNotes
	out.AllergyStatus = p.AllergyStatus
	out.MealRoutine = MealRoutine{MealFrequency: p.MealFrequency, MealSlots: []MealSlotConfig{}, WakeTime: p.WakeTime,
		SleepTime: p.SleepTime, Timezone: p.Timezone}
	_ = json.Unmarshal(p.MealSlots, &out.MealSlots)
	_ = json.Unmarshal(p.MealPreferences, &out.MealPreferences)
	out.Budget = Budget{BudgetPeriod: p.BudgetPeriod, BudgetAmount: p.BudgetAmount, BudgetMinAmount: p.BudgetMinAmount, Currency: p.Currency}
	out.Settings = Settings{Theme: p.Theme, HydrationTargetMl: p.HydrationTargetMl, VolumeUnit: p.VolumeUnit, DateFormat: p.DateFormat}
	out.FirstName = p.FirstName
	out.OnboardingCompletedAt = p.OnboardingCompletedAt
	if out.OnboardingCompletedAt != nil {
		t := out.OnboardingCompletedAt.UTC()
		out.OnboardingCompletedAt = &t
	}
	out.UpdatedAt = p.UpdatedAt.UTC()
	return out
}

func (p Profile) ToParams(userID uuid.UUID) db.UpsertProfileParams {
	slotsJSON, _ := json.Marshal(p.MealSlots)
	prefsJSON, _ := json.Marshal(p.MealPreferences)
	out := db.UpsertProfileParams{
		UserID: userID, FirstName: FirstNameOf(p.FullName), BiologicalSex: p.BiologicalSex, CountryCode: p.CountryCode,
		Region: p.Region, HeightCm: p.HeightCm, WeightKg: p.WeightKg, TargetWeightKg: p.TargetWeightKg,
		WeightUnit: p.WeightUnit, HeightUnit: p.HeightUnit, Goal: p.Goal, SecondaryGoals: p.SecondaryGoals,
		GoalDescription: p.GoalDescription, ActivityLevel: p.ActivityLevel, ExerciseDaysPerWeek: p.ExerciseDaysPerWeek,
		FoodPreferenceNotes: p.FoodPreferenceNotes, AllergyStatus: p.AllergyStatus, WakeTime: p.WakeTime,
		SleepTime: p.SleepTime, WorkRoutine: p.WorkRoutine, MealFrequency: p.MealFrequency, MealSlots: slotsJSON,
		MealPreferences: prefsJSON, BudgetAmount: p.BudgetAmount, BudgetMinAmount: p.BudgetMinAmount,
		BudgetPeriod: p.BudgetPeriod, Currency: p.Currency, Timezone: p.Timezone, Language: p.Language, Theme: p.Theme,
		HydrationTargetMl: p.HydrationTargetMl, VolumeUnit: p.VolumeUnit, DateFormat: p.DateFormat,
	}
	if out.SecondaryGoals == nil {
		out.SecondaryGoals = []string{}
	}
	if p.DateOfBirth != nil {
		if d, ok := httpx.ParseDate(*p.DateOfBirth); ok {
			out.DateOfBirth = &d
		}
	}
	return out
}

// DailyBudget converts the stored budget to a per-day amount (upper bound), or nil when unset.
func DailyBudget(p db.Profile) *float64 {
	if p.BudgetAmount == nil || p.BudgetPeriod == nil {
		return nil
	}
	d := *p.BudgetAmount
	switch *p.BudgetPeriod {
	case "weekly":
		d /= 7
	case "monthly":
		d = d * 12 / 365
	}
	return &d
}

// TargetsFor computes nutrition targets for a stored profile.
func TargetsFor(p db.Profile, now time.Time) nutrition.Targets {
	return nutrition.Calculate(nutrition.Inputs{
		DateOfBirth: p.DateOfBirth, Gender: p.BiologicalSex, HeightCm: p.HeightCm, WeightKg: p.WeightKg,
		ActivityLevel: p.ActivityLevel, Goal: p.Goal, HydrationTarget: p.HydrationTargetMl,
	}, now)
}
