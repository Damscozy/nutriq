// Package foods is the food catalogue: search, categories, details, servings, nutrition calculation,
// catalogue administration and seeding (ADR-004, ADR-007).
package foods

import (
	"time"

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

// Food is the list representation (packages/api-contracts/contract.md). per_100g and per_serving are null when
// the catalogue has no energy and macro values for the food: a missing value is never shown as zero.
type Food struct {
	ID                 uuid.UUID         `json:"id"`
	Slug               string            `json:"slug"`
	Name               string            `json:"name"`
	LocalNames         []string          `json:"local_names"`
	Category           string            `json:"category"`
	CategoryName       string            `json:"category_name"`
	FoodType           string            `json:"food_type"`
	Cuisine            *string           `json:"cuisine"`
	CountryCode        *string           `json:"country_code"`
	PreparationMethod  *string           `json:"preparation_method"`
	ImageURL           *string           `json:"image_url"`
	Description        string            `json:"description"`
	Ingredients        []string          `json:"ingredients"`
	ServingSizeG       float64           `json:"serving_size_g"`
	ServingDescription string            `json:"serving_description"`
	HasNutrition       bool              `json:"has_nutrition"`
	Per100g            *Per100           `json:"per_100g"`
	PerServing         *nutrition.Macros `json:"per_serving"`
	DietTags           []string          `json:"diet_tags"`
	Allergens          []string          `json:"allergens"`
	PriceEstimate      *Price            `json:"price_estimate"`
	Source             Source            `json:"source"`
	Status             string            `json:"status"`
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

func ToFood(f db.Food, categoryNames map[string]string) Food {
	out := Food{
		ID: f.ID, Slug: f.Slug, Name: f.Name, LocalNames: f.LocalNames, Category: f.Category, CategoryName: categoryNames[f.Category],
		FoodType: f.FoodType, Cuisine: f.Cuisine, CountryCode: f.CountryCode, PreparationMethod: f.PreparationMethod,
		ImageURL: f.ImageUrl, Description: f.Description, Ingredients: f.Ingredients, ServingSizeG: f.ServingSizeG,
		ServingDescription: f.ServingDescription, HasNutrition: f.HasCoreNutrition,
		DietTags: f.DietTags, Allergens: f.Allergens, Status: f.Status,
		Source: Source{Name: f.SourceName, Reference: f.SourceReference, VerificationStatus: f.VerificationStatus},
	}
	if out.CategoryName == "" {
		out.CategoryName = f.Category
	}
	if f.HasCoreNutrition {
		per100 := Per100Macros(f)
		out.Per100g = &Per100{Macros: per100, FiberG: f.Fiber100g}
		ps := nutrition.ForGrams(per100, f.ServingSizeG).Rounded()
		out.PerServing = &ps
	}
	if f.PriceAmount != nil && f.PricePerG != nil && f.PriceCurrency != nil {
		out.PriceEstimate = &Price{Amount: *f.PriceAmount, Currency: *f.PriceCurrency, PerG: *f.PricePerG}
	}
	return out
}

type NutrientValue struct {
	Code               string     `json:"code"`
	Name               string     `json:"name"`
	Unit               string     `json:"unit"`
	Amount             float64    `json:"amount"`
	PerQuantity        float64    `json:"per_quantity"`
	PerUnit            string     `json:"per_unit"`
	Basis              string     `json:"basis"`
	VerificationStatus string     `json:"verification_status"`
	SourceID           uuid.UUID  `json:"source_id"`
	SourceReference    *string    `json:"source_reference"`
	ReviewedAt         *time.Time `json:"reviewed_at"`
}

type ServingOut struct {
	ID                 uuid.UUID `json:"id"`
	Label              string    `json:"label"`
	Quantity           float64   `json:"quantity"`
	Unit               string    `json:"unit"`
	Grams              float64   `json:"grams"`
	IsDefault          bool      `json:"is_default"`
	Basis              string    `json:"basis"`
	VerificationStatus string    `json:"verification_status"`
	SourceID           uuid.UUID `json:"source_id"`
	SourceReference    *string   `json:"source_reference"`
}

type AllergenOut struct {
	Allergen string  `json:"allergen"`
	Presence string  `json:"presence"`
	Notes    *string `json:"notes"`
}

type IngredientOut struct {
	Position     int32      `json:"position"`
	Name         string     `json:"name"`
	FoodID       *uuid.UUID `json:"food_id"`
	FoodSlug     *string    `json:"food_slug"`
	FoodName     *string    `json:"food_name"`
	GramsPer100g *float64   `json:"grams_per_100g"`
	Notes        *string    `json:"notes"`
}

type ImageOut struct {
	URL         string  `json:"url"`
	AltText     string  `json:"alt_text"`
	Attribution *string `json:"attribution"`
	Licence     *string `json:"licence"`
	IsPrimary   bool    `json:"is_primary"`
}

type Named struct {
	Slug string `json:"slug"`
	Name string `json:"name"`
}

// Verification summarises how trustworthy a food's numbers are, for the badge on the detail screen.
type Verification struct {
	Status     string     `json:"status"` // lowest status across core nutrients; "none" when there is no data
	Basis      string     `json:"basis"`  // measured | label | calculated | estimated | mixed | none
	ReviewedAt *time.Time `json:"reviewed_at"`
	Summary    string     `json:"summary"`
}

type FoodDetail struct {
	Food
	PreparationMethodDetail *Named             `json:"preparation_method_detail"`
	Nutrients               []NutrientValue    `json:"nutrients"`
	MissingNutrients        []string           `json:"missing_nutrients"`
	Servings                []ServingOut       `json:"servings"`
	AllergenDetails         []AllergenOut      `json:"allergen_details"`
	DietaryAttributes       []string           `json:"dietary_attributes"`
	IngredientDetails       []IngredientOut    `json:"ingredient_details"`
	Images                  []ImageOut         `json:"images"`
	Sources                 []nutrition.Source `json:"sources"`
	Verification            Verification       `json:"verification"`
	NutrientDefinitions     []NutrientDefOut   `json:"nutrient_definitions"`
}

type NutrientDefOut struct {
	Code string `json:"code"`
	Name string `json:"name"`
	Unit string `json:"unit"`
}

// Conversion is a unit the client may offer for a food and its weight in grams.
type Conversion struct {
	Unit         string  `json:"unit"`
	GramsPerUnit float64 `json:"grams_per_unit"`
	Basis        string  `json:"basis"` // mass (universal) | serving (food record) | density (derived from a volume record)
	Note         string  `json:"note"`
}

type ServingsResponse struct {
	FoodID      uuid.UUID    `json:"food_id"`
	Servings    []ServingOut `json:"servings"`
	Conversions []Conversion `json:"conversions"`
}
