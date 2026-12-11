package profiles

import (
	"testing"
	"time"

	"github.com/nutriq/backend/internal/httpx"
)

func valid() Profile {
	p := Default("Ada")
	dob := "1990-01-01"
	p.DateOfBirth = &dob
	return p
}

func TestValidateDefaultProfile(t *testing.T) {
	v := httpx.NewValidator()
	valid().Validate(v, "", time.Now())
	if !v.Valid() {
		t.Fatalf("default profile invalid: %v", v.Err())
	}
}

func TestValidateSlots(t *testing.T) {
	p := valid()
	p.MealSlots = []MealSlotConfig{{"lunch", "Lunch", "13:00", true}, {"lunch", "Lunch 2", "14:00", true}}
	v := httpx.NewValidator()
	p.Validate(v, "", time.Now())
	if v.Valid() {
		t.Fatal("duplicate standard slot accepted")
	}
	p.MealSlots = []MealSlotConfig{{"custom", "Pre-gym", "17:00", true}, {"custom", "Late snack", "21:00", false}}
	v = httpx.NewValidator()
	p.Validate(v, "", time.Now())
	if !v.Valid() {
		t.Fatalf("custom slots rejected: %v", v.Err())
	}
}

func TestValidateBudgetPairing(t *testing.T) {
	p := valid()
	amt := 4000.0
	p.BudgetAmount = &amt
	v := httpx.NewValidator()
	p.Validate(v, "", time.Now())
	if v.Valid() {
		t.Fatal("budget without period accepted")
	}
}

func TestDefaultSlots(t *testing.T) {
	count := func(n int) int {
		c := 0
		for _, s := range DefaultSlots(n) {
			if s.Enabled {
				c++
			}
		}
		return c
	}
	if count(3) != 3 || count(4) != 4 || count(5) != 5 {
		t.Fatal("default slot counts wrong")
	}
}
