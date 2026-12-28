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
	RootCategory       string            `json:"root_category"`
	FoodType           string            `json:"food_type"`
	Cuisine            *string           `json:"cuisine"`
	CountryCode        *string           `json:"country_code"`
	Region             *string           `json:"region"`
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
	AllergenStatus     string            `json:"allergen_status"`
	PriceEstimate      *Price            `json:"price_estimate"`
	Source             Source            `json:"source"`
	Status             string            `json:"status"`
	CreatedAt          time.Time         `json:"created_at"`
	// Eligibility is the caller's personal suitability result; present only when requested by a signed-in user.
	Eligibility *Eligibility `json:"eligibility,omitempty"`
	IsFavourite *bool        `json:"is_favourite,omitempty"`
}

// Eligibility statuses (Phase 3 food eligibility service).
const (
	Eligible         = "eligible"
	Excluded         = "excluded"
	RequiresReview   = "requires_review"
	InsufficientData = "insufficient_data"
)

// Eligibility says whether a food suits one user's allergies and dietary restrictions, and why.
type Eligibility struct {
	Status  string              `json:"status"`
	Reasons []EligibilityReason `json:"reasons"`
}

type EligibilityReason struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	// Effect is what the reason does to the result: exclude, review, insufficient or info.
	Effect string `json:"effect"`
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
		RootCategory: f.RootCategory, FoodType: f.FoodType, Cuisine: f.Cuisine, CountryCode: f.CountryCode, Region: f.Region,
		PreparationMethod: f.PreparationMethod, AllergenStatus: f.AllergenStatus, CreatedAt: f.CreatedAt.UTC(),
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
	Description        *string   `json:"description"`
	VolumeML           *float64  `json:"volume_ml"`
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
	Allergen           string  `json:"allergen"`
	Name               string  `json:"name"`
	Presence           string  `json:"presence"`
	Notes              *string `json:"notes"`
	VerificationStatus string  `json:"verification_status"`
	// Via names the linked ingredient food the allergen comes from; empty for the food's own record.
	Via *string `json:"via"`
}

type AttributeOut struct {
	Code               string `json:"code"`
	Name               string `json:"name"`
	Value              bool   `json:"value"`
	Basis              string `json:"basis"`
	VerificationStatus string `json:"verification_status"`
}

type TranslationOut struct {
	LanguageCode     string   `json:"language_code"`
	Region           *string  `json:"region"`
	DisplayName      string   `json:"display_name"`
	AlternativeNames []string `json:"alternative_names"`
	Notes            *string  `json:"notes"`
}

type IngredientOut struct {
	Position     int32      `json:"position"`
	Name         string     `json:"name"`
	FoodID       *uuid.UUID `json:"food_id"`
	FoodSlug     *string    `json:"food_slug"`
	FoodName     *string    `json:"food_name"`
	Quantity     *float64   `json:"quantity"`
	Unit         *string    `json:"unit"`
	GramsPer100g *float64   `json:"grams_per_100g"`
	Notes        *string    `json:"preparation_notes"`
}

type ImageOut struct {
	URL         string  `json:"url"`
	AltText     string  `json:"alt_text"`
	ImageType   string  `json:"image_type"`
	Source      *string `json:"source"`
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
	Status     string     `json:"status"` // verified | estimated | unverified | incomplete | rejected (food level)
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
	Translations            []TranslationOut   `json:"translations"`
	AllergenDetails         []AllergenOut      `json:"allergen_details"`
	DietaryAttributes       []AttributeOut     `json:"dietary_attributes"`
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
