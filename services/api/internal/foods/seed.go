package foods

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods/seeddata"
)

type seedFood struct {
	Slug               string   `json:"slug"`
	Name               string   `json:"name"`
	LocalNames         []string `json:"local_names"`
	Category           string   `json:"category"`
	CountryCode        *string  `json:"country_code"`
	Description        string   `json:"description"`
	Ingredients        []string `json:"ingredients"`
	ServingSizeG       float64  `json:"serving_size_g"`
	ServingDescription string   `json:"serving_description"`
	Kcal               float64  `json:"kcal_100g"`
	Protein            float64  `json:"protein_100g"`
	Carbs              float64  `json:"carbs_100g"`
	Fat                float64  `json:"fat_100g"`
	Fiber              *float64 `json:"fiber_100g"`
	Animal             string   `json:"animal"`
	Allergens          []string `json:"allergens"`
	MealRoles          []string `json:"meal_roles"`
	PriceNGNPer100g    *float64 `json:"price_ngn_per_100g"`
	SourceName         string   `json:"source_name"`
	SourceReference    *string  `json:"source_reference"`
	VerificationStatus string   `json:"verification_status"`
}

// DietTagsFor derives compatible diets from the most restrictive animal ingredient present.
func DietTagsFor(animal string) ([]string, error) {
	switch animal {
	case "none":
		return []string{"vegan", "vegetarian", "pescatarian", "flexitarian", "omnivore", "other"}, nil
	case "dairy_egg":
		return []string{"vegetarian", "pescatarian", "flexitarian", "omnivore", "other"}, nil
	case "fish":
		return []string{"pescatarian", "flexitarian", "omnivore", "other"}, nil
	case "poultry", "meat":
		return []string{"flexitarian", "omnivore", "other"}, nil
	}
	return nil, fmt.Errorf("unknown animal class %q", animal)
}

// SeedParams decodes the embedded catalogue into upsert parameters.
func SeedParams() ([]db.UpsertFoodParams, error) {
	var items []seedFood
	if err := json.Unmarshal(seeddata.FoodsJSON, &items); err != nil {
		return nil, fmt.Errorf("decode seed foods: %w", err)
	}
	ngn := "NGN"
	out := make([]db.UpsertFoodParams, 0, len(items))
	for _, it := range items {
		tags, err := DietTagsFor(it.Animal)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", it.Slug, err)
		}
		p := db.UpsertFoodParams{
			Slug: it.Slug, Name: it.Name, LocalNames: nonNil(it.LocalNames), Category: it.Category, CountryCode: it.CountryCode,
			Description: it.Description, Ingredients: nonNil(it.Ingredients), ServingSizeG: it.ServingSizeG,
			ServingDescription: it.ServingDescription, Kcal100g: it.Kcal, Protein100g: it.Protein, Carbs100g: it.Carbs,
			Fat100g: it.Fat, Fiber100g: it.Fiber, DietTags: tags, Allergens: nonNil(it.Allergens), MealRoles: nonNil(it.MealRoles),
			SourceName: it.SourceName, SourceReference: it.SourceReference, VerificationStatus: it.VerificationStatus,
		}
		if it.PriceNGNPer100g != nil {
			per := 100.0
			p.PriceAmount, p.PriceCurrency, p.PricePerG = it.PriceNGNPer100g, &ngn, &per
		}
		out = append(out, p)
	}
	return out, nil
}

// Seed upserts the embedded catalogue by slug. Safe to run repeatedly.
func Seed(ctx context.Context, q *db.Queries) (int, error) {
	params, err := SeedParams()
	if err != nil {
		return 0, err
	}
	for _, p := range params {
		if _, err := q.UpsertFood(ctx, p); err != nil {
			return 0, fmt.Errorf("upsert %s: %w", p.Slug, err)
		}
	}
	return len(params), nil
}

func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
