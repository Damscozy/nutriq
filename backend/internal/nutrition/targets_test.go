package nutrition

import (
	"testing"
	"time"
)

func ptr[T any](v T) *T { return &v }

func TestCalculate_MaleModerateMaintain(t *testing.T) {
	now := time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC)
	in := Inputs{DateOfBirth: ptr(time.Date(1996, 1, 1, 0, 0, 0, 0, time.UTC)), Gender: ptr("male"),
		HeightCm: ptr(180.0), WeightKg: ptr(80.0), ActivityLevel: ptr("moderate"), Goal: ptr("maintain_weight")}
	got := Calculate(in, now)
	// BMR = 800 + 1125 - 150 + 5 = 1780; ×1.55 = 2759
	if got.Calories != 2759 {
		t.Fatalf("calories = %v, want 2759", got.Calories)
	}
	if got.ProteinG != 96 {
		t.Fatalf("protein = %v, want 96", got.ProteinG)
	}
	if !got.Complete || got.WaterMl != 2650 {
		t.Fatalf("complete=%v water=%d", got.Complete, got.WaterMl)
	}
	sum := got.ProteinG*4 + got.CarbsG*4 + got.FatG*9
	if sum < got.Calories-5 || sum > got.Calories+5 {
		t.Fatalf("macro energy %v does not add up to %v", sum, got.Calories)
	}
}

func TestCalculate_FloorApplied(t *testing.T) {
	now := time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC)
	in := Inputs{DateOfBirth: ptr(time.Date(1950, 1, 1, 0, 0, 0, 0, time.UTC)), Gender: ptr("female"),
		HeightCm: ptr(150.0), WeightKg: ptr(45.0), ActivityLevel: ptr("sedentary"), Goal: ptr("lose_weight")}
	got := Calculate(in, now)
	if got.Calories != 1200 {
		t.Fatalf("calories = %v, want floor 1200", got.Calories)
	}
}

func TestCalculate_IncompleteNeverFabricates(t *testing.T) {
	got := Calculate(Inputs{WeightKg: ptr(70.0)}, time.Now())
	if got.Complete || got.Calories != 0 || got.Method != "incomplete_profile" {
		t.Fatalf("expected incomplete targets, got %+v", got)
	}
	if got.WaterMl != 2100 {
		t.Fatalf("water = %d, want 2100", got.WaterMl)
	}
}

func TestHydration_UserOverrideWins(t *testing.T) {
	got := Calculate(Inputs{WeightKg: ptr(70.0), HydrationTarget: ptr(int32(3000))}, time.Now())
	if got.WaterMl != 3000 {
		t.Fatalf("water = %d", got.WaterMl)
	}
}

func TestHydrationRecommendation_Clamped(t *testing.T) {
	if r := HydrationRecommendation(30, "sedentary"); r.RecommendedMl != 1500 {
		t.Fatalf("low clamp: %d", r.RecommendedMl)
	}
	if r := HydrationRecommendation(200, "very_active"); r.RecommendedMl != 4500 {
		t.Fatalf("high clamp: %d", r.RecommendedMl)
	}
}

func TestCalculate_GoalNeverAddsDeficitOrSurplus(t *testing.T) {
	now := time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC)
	base := Inputs{DateOfBirth: ptr(time.Date(1996, 1, 1, 0, 0, 0, 0, time.UTC)), Gender: ptr("male"),
		HeightCm: ptr(180.0), WeightKg: ptr(80.0), ActivityLevel: ptr("moderate")}
	for _, g := range []string{"lose_weight", "gain_weight", "build_muscle", "maintain_weight"} {
		in := base
		in.Goal = ptr(g)
		if got := Calculate(in, now); got.Calories != 2759 {
			t.Fatalf("%s: calories = %v, want maintenance 2759", g, got.Calories)
		}
	}
}
