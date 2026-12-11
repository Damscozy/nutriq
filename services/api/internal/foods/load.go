package foods

import (
	"context"
	"slices"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
)

// LoadInput rebuilds the complete FoodInput of a stored food, so partial admin updates (PATCH, one nutrient, one
// serving) and upserting imports go through the same validation and Save path as full replacements.
func LoadInput(ctx context.Context, q *db.Queries, id uuid.UUID) (FoodInput, error) {
	f, err := q.GetFood(ctx, id)
	if err != nil {
		return FoodInput{}, err
	}
	sources, err := q.ListDataSources(ctx)
	if err != nil {
		return FoodInput{}, err
	}
	slugOf := map[uuid.UUID]string{}
	for _, s := range sources {
		slugOf[s.ID] = s.Slug
	}
	in := FoodInput{Slug: f.Slug, Name: f.Name, Category: f.Category, FoodType: f.FoodType, Cuisine: f.Cuisine, CountryCode: f.CountryCode,
		Region: f.Region, PreparationMethod: f.PreparationMethod, Description: f.Description, AllergenStatus: f.AllergenStatus,
		MealRoles: f.MealRoles, Status: f.Status, Translations: []TranslationInput{}, Ingredients: []IngredientInput{},
		Nutrients: []NutrientInput{}, Servings: []ServingInput{}, Allergens: []AllergenInput{}, DietaryAttributes: []AttributeInput{},
		Images: []ImageInput{}}
	if f.PriceAmount != nil && f.PricePerG != nil && f.PriceCurrency != nil {
		in.Price = &PriceInput{Amount: *f.PriceAmount, Currency: *f.PriceCurrency, PerG: *f.PricePerG}
	}
	trs, err := q.ListFoodTranslations(ctx, id)
	if err != nil {
		return FoodInput{}, err
	}
	for _, t := range trs {
		in.Translations = append(in.Translations, TranslationInput{LanguageCode: t.LanguageCode, Region: t.Region, DisplayName: t.DisplayName,
			AlternativeNames: t.AlternativeNames, Notes: t.Notes})
	}
	ns, err := q.ListFoodNutrients(ctx, []uuid.UUID{id})
	if err != nil {
		return FoodInput{}, err
	}
	for _, n := range ns {
		in.Nutrients = append(in.Nutrients, NutrientInput{Code: n.NutrientCode, Amount: n.Amount, PerQuantity: n.PerQuantity, PerUnit: n.PerUnit,
			Basis: n.Basis, VerificationStatus: n.VerificationStatus, Source: slugOf[n.DataSourceID], SourceReference: n.SourceReference,
			ReviewedAt: n.ReviewedAt})
	}
	sv, err := q.ListFoodServings(ctx, []uuid.UUID{id})
	if err != nil {
		return FoodInput{}, err
	}
	for _, s := range sv {
		in.Servings = append(in.Servings, ServingInput{Label: s.Label, Description: s.Description, Quantity: s.Quantity, Unit: s.Unit,
			Grams: s.Grams, IsDefault: s.IsDefault, Basis: s.Basis, VerificationStatus: s.VerificationStatus, Source: slugOf[s.DataSourceID],
			SourceReference: s.SourceReference})
	}
	al, err := q.ListFoodAllergens(ctx, id)
	if err != nil {
		return FoodInput{}, err
	}
	for _, a := range al {
		x := AllergenInput{Allergen: a.Allergen, Presence: a.Presence, Notes: a.Notes, VerificationStatus: a.VerificationStatus}
		if a.DataSourceID != nil {
			s := slugOf[*a.DataSourceID]
			x.Source = &s
		}
		in.Allergens = append(in.Allergens, x)
	}
	attrs, err := q.ListFoodDietaryAttributes(ctx, []uuid.UUID{id})
	if err != nil {
		return FoodInput{}, err
	}
	for _, a := range attrs {
		// Attributes computed by DeriveAttributes are recomputed on save, so they follow the new data.
		if a.Basis == "derived" && slices.Contains(derivedCodes, a.Attribute) {
			continue
		}
		v := a.Value
		in.DietaryAttributes = append(in.DietaryAttributes, AttributeInput{Code: a.Attribute, Value: &v, Basis: a.Basis, VerificationStatus: a.VerificationStatus})
	}
	ings, err := q.ListFoodIngredients(ctx, id)
	if err != nil {
		return FoodInput{}, err
	}
	for _, i := range ings {
		in.Ingredients = append(in.Ingredients, IngredientInput{Name: i.Name, FoodID: i.IngredientFoodID, Quantity: i.Quantity, Unit: i.Unit,
			GramsPer100g: i.GramsPer100g, Notes: i.Notes})
	}
	ims, err := q.ListFoodImages(ctx, id)
	if err != nil {
		return FoodInput{}, err
	}
	for _, im := range ims {
		in.Images = append(in.Images, ImageInput{URL: im.Url, AltText: im.AltText, ImageType: im.ImageType, Source: im.Source,
			Attribution: im.Attribution, Licence: im.Licence, IsPrimary: im.IsPrimary})
	}
	return in, nil
}
