package nutrition

import (
	"math"
	"time"
)

// Inputs are the profile facts the calculator needs. Missing values (nil) mean targets cannot be computed.
type Inputs struct {
	DateOfBirth     *time.Time
	Gender          *string
	HeightCm        *float64
	WeightKg        *float64
	ActivityLevel   *string
	Goal            *string
	HydrationTarget *int32 // user override
}

type Targets struct {
	Macros
	WaterMl  int      `json:"water_ml"`
	Method   string   `json:"method"`
	Notes    []string `json:"notes"`
	Complete bool     `json:"-"`
}

var activityFactor = map[string]float64{
	"sedentary": 1.2, "light": 1.375, "moderate": 1.55, "active": 1.725, "very_active": 1.9,
}

const disclaimer = "These are general estimates, not medical advice. Speak to a doctor or registered dietitian if you are pregnant, breastfeeding, managing a medical condition or have a history of disordered eating."

func ageOn(dob time.Time, now time.Time) int {
	age := now.Year() - dob.Year()
	if now.YearDay() < dob.YearDay() {
		age--
	}
	return age
}

// Calculate returns estimated maintenance energy (Mifflin-St Jeor BMR × activity factor). The goal never adds an
// automatic calorie deficit or surplus: that is a decision for the user and, where needed, a clinician.
// If any required input is missing, it returns Complete=false with zero macros (targets are never fabricated).
func Calculate(in Inputs, now time.Time) Targets {
	t := Targets{Method: "mifflin_st_jeor", Notes: []string{disclaimer}}
	if in.WeightKg != nil {
		t.WaterMl = HydrationRecommendation(*in.WeightKg, deref(in.ActivityLevel)).RecommendedMl
	}
	if in.HydrationTarget != nil {
		t.WaterMl = int(*in.HydrationTarget)
	}
	if in.DateOfBirth == nil || in.HeightCm == nil || in.WeightKg == nil || in.ActivityLevel == nil {
		t.Method = "incomplete_profile"
		t.Notes = append([]string{"Add your date of birth, height, weight and activity level to see calorie and macro targets."}, t.Notes...)
		return t
	}
	age := float64(ageOn(*in.DateOfBirth, now))
	w, h := *in.WeightKg, *in.HeightCm
	bmr := 10*w + 6.25*h - 5*age
	gender := deref(in.Gender)
	switch gender {
	case "male":
		bmr += 5
	case "female":
		bmr -= 161
	default:
		// Average of the male and female constants when sex is not specified.
		bmr -= 78
		t.Notes = append(t.Notes, "Your energy estimate uses an average of the male and female formulas because sex was not specified.")
	}
	factor, ok := activityFactor[*in.ActivityLevel]
	if !ok {
		factor = 1.2
	}
	tdee := bmr * factor
	goal := deref(in.Goal)
	kcal := tdee
	switch goal {
	case "lose_weight", "gain_weight", "build_muscle":
		t.Notes = append(t.Notes, "This is your estimated maintenance energy. NutriQ does not set a calorie deficit or surplus for you; a registered dietitian can help you choose one safely.")
	}
	floor := 1500.0
	if gender == "female" {
		floor = 1200
	}
	if kcal < floor {
		kcal = floor
		t.Notes = append(t.Notes, "Your calorie target has been held at a safe minimum.")
	}
	proteinPerKg := 1.2
	switch goal {
	case "build_muscle":
		proteinPerKg = 1.8
	case "lose_weight", "gain_weight":
		proteinPerKg = 1.5
	}
	protein := proteinPerKg * w
	fat := kcal * 0.28 / 9
	carbs := math.Max(0, (kcal-protein*4-fat*9)/4)
	t.Macros = Macros{Calories: math.Round(kcal), ProteinG: Round1(protein), CarbsG: Round1(carbs), FatG: Round1(fat)}
	t.Complete = true
	return t
}

type Hydration struct {
	RecommendedMl int      `json:"recommended_ml"`
	Rationale     []string `json:"rationale"`
	Disclaimer    string   `json:"disclaimer"`
}

// HydrationRecommendation: 30-35 ml/kg depending on activity, rounded to 50 ml, clamped 1500-4500 ml.
func HydrationRecommendation(weightKg float64, activity string) Hydration {
	perKg := 30.0
	rationale := []string{"Based on about 30 ml per kg of body weight."}
	switch activity {
	case "active", "very_active":
		perKg = 35
		rationale = []string{"Based on about 35 ml per kg of body weight because you are very active."}
	case "moderate":
		perKg = 33
		rationale = []string{"Based on about 33 ml per kg of body weight for a moderately active routine."}
	}
	ml := math.Round(weightKg*perKg/50) * 50
	ml = math.Max(1500, math.Min(4500, ml))
	rationale = append(rationale, "Drink more in hot weather, when you sweat a lot, or if you feel thirsty. Food also contributes water.")
	return Hydration{
		RecommendedMl: int(ml),
		Rationale:     rationale,
		Disclaimer:    "This is a general guideline, not a medical requirement. People with kidney, heart or other medical conditions should follow their clinician's advice.",
	}
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
