// Package foods is the food catalogue: search, categories, details and catalogue seeding.
package foods

import (
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/nutrition"
)

type Per100 struct {
	nutrition.Macros
	FiberG *float64 `json:"fiber_g"`
}

type Price struct {
	Amount   float64 `json:"amount"`
	Currency string  `json:"currency"`
	PerG     float64 `json:"per_g"`
}

type Source struct {
	Name               string  `json:"name"`
	Reference          *string `json:"reference"`
	VerificationStatus string  `json:"verification_status"`
}

// Food is the contract representation (packages/api-contracts/contract.md).
type Food struct {
	ID                 uuid.UUID        `json:"id"`
	Name               string           `json:"name"`
	LocalNames         []string         `json:"local_names"`
	Category           string           `json:"category"`
	CountryCode        *string          `json:"country_code"`
	ImageURL           *string          `json:"image_url"`
	Description        string           `json:"description"`
	Ingredients        []string         `json:"ingredients"`
	ServingSizeG       float64          `json:"serving_size_g"`
	ServingDescription string           `json:"serving_description"`
	Per100g            Per100           `json:"per_100g"`
	PerServing         nutrition.Macros `json:"per_serving"`
	DietTags           []string         `json:"diet_tags"`
	Allergens          []string         `json:"allergens"`
	PriceEstimate      *Price           `json:"price_estimate"`
	Source             Source           `json:"source"`
}

func Per100Macros(f db.Food) nutrition.Macros {
	return nutrition.Macros{Calories: f.Kcal100g, ProteinG: f.Protein100g, CarbsG: f.Carbs100g, FatG: f.Fat100g}
}

// PriceFor estimates the cost of `grams` of a food, or nil when no price is known.
func PriceFor(f db.Food, grams float64) *float64 {
	if f.PriceAmount == nil || f.PricePerG == nil || *f.PricePerG <= 0 {
		return nil
	}
	v := nutrition.Round1(*f.PriceAmount * grams / *f.PricePerG)
	return &v
}

func ToFood(f db.Food) Food {
	per100 := Per100Macros(f)
	out := Food{
		ID: f.ID, Name: f.Name, LocalNames: f.LocalNames, Category: f.Category, CountryCode: f.CountryCode,
		ImageURL: f.ImageUrl, Description: f.Description, Ingredients: f.Ingredients, ServingSizeG: f.ServingSizeG,
		ServingDescription: f.ServingDescription,
		Per100g:            Per100{Macros: per100, FiberG: f.Fiber100g},
		PerServing:         nutrition.ForGrams(per100, f.ServingSizeG).Rounded(),
		DietTags:           f.DietTags, Allergens: f.Allergens,
		Source: Source{Name: f.SourceName, Reference: f.SourceReference, VerificationStatus: f.VerificationStatus},
	}
	if f.PriceAmount != nil && f.PricePerG != nil && f.PriceCurrency != nil {
		out.PriceEstimate = &Price{Amount: *f.PriceAmount, Currency: *f.PriceCurrency, PerG: *f.PricePerG}
	}
	return out
}

var categoryNames = map[string]string{
	"grains_starches": "Grains & starches",
	"swallows":        "Swallows",
	"legumes":         "Beans & legumes",
	"soups_stews":     "Soups & stews",
	"proteins":        "Meat & poultry",
	"fish_seafood":    "Fish & seafood",
	"eggs_dairy":      "Eggs & dairy",
	"vegetables":      "Vegetables",
	"fruits":          "Fruits",
	"snacks":          "Snacks",
	"breakfast":       "Breakfast",
}

func CategoryName(slug string) string {
	if n, ok := categoryNames[slug]; ok {
		return n
	}
	return slug
}
