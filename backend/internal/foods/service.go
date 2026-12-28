package foods

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
)

type Query struct {
	Q                 string
	Category          string
	FoodType          string
	Cuisine           string
	Country           string
	Diet              string
	Ingredient        string
	Verification      string
	PreparationMethod string
	Attribute         string
	MinProtein        *float64
	MaxKcal           *float64
	ExcludeAllergens  []string
	IDs               []uuid.UUID
	WithNutritionOnly bool
	IncludeArchived   bool
	Sort              string
	Limit             int
	Cursor            string
	// ForUser, when set, adds that user's eligibility result and favourite flag to every item.
	ForUser *uuid.UUID
}

type Page struct {
	Items      []Food  `json:"items"`
	NextCursor *string `json:"next_cursor"`
	Total      int     `json:"total"`
}

// EligibilityChecker evaluates foods against one user's allergies and dietary restrictions (package eligibility).
type EligibilityChecker interface {
	Check(ctx context.Context, userID uuid.UUID, fs []db.Food) (map[uuid.UUID]Eligibility, error)
}

type Service struct {
	Q           *db.Queries
	Tx          database.TxRunner
	Eligibility EligibilityChecker
}

// SortOptions: popular ranks by distinct users who ate or accepted the food in the last 90 days (real usage only);
// newest is recently added.
var SortOptions = []string{"name", "relevance", "popular", "newest", "energy_asc", "energy_desc", "protein_desc"}

type cursor struct {
	Offset int `json:"o"`
}

func strPtr(s string) *string {
	if s = strings.TrimSpace(s); s == "" {
		return nil
	}
	return &s
}

// Fold lowercases and strips diacritics ("Àmàlà" → "amala") so Yoruba/Igbo tone marks never block a match.
func Fold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

// tokens splits a query into at most 6 search tokens of letters and digits.
func tokens(q string) []string {
	f := strings.FieldsFunc(Fold(q), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	if len(f) > 6 {
		f = f[:6]
	}
	return f
}

// PrefixTSQuery builds a safe prefix query ("jol ric" → "jol:* & ric:*"); tokens contain only letters/digits,
// so no tsquery operator can be injected.
func PrefixTSQuery(q string) string {
	ts := tokens(q)
	parts := make([]string, len(ts))
	for i, t := range ts {
		parts[i] = t + ":*"
	}
	return strings.Join(parts, " & ")
}

func (s Service) categoryNames(ctx context.Context) (map[string]string, error) {
	cats, err := s.Q.ListCategoryNames(ctx)
	if err != nil {
		return nil, err
	}
	m := make(map[string]string, len(cats))
	for _, c := range cats {
		m[c.Slug] = c.Name
	}
	return m, nil
}

// List runs a filtered (and, with Q, ranked) catalogue query.
func (s Service) List(ctx context.Context, in Query) (Page, error) {
	if in.Limit <= 0 || in.Limit > 50 {
		in.Limit = 20
	}
	v := httpx.NewValidator()
	if in.Sort == "" {
		in.Sort = "name"
		if strings.TrimSpace(in.Q) != "" {
			in.Sort = "relevance"
		}
	}
	v.Check(slices.Contains(SortOptions, in.Sort), "sort", "must be one of "+strings.Join(SortOptions, ", "))
	if in.FoodType != "" {
		v.Check(slices.Contains(FoodTypes, in.FoodType), "food_type", "must be one of "+strings.Join(FoodTypes, ", "))
	}
	if in.Attribute != "" {
		_, ok := AttributeNames[in.Attribute]
		v.Check(ok, "attribute", "is not a known dietary attribute")
	}
	if in.MinProtein != nil {
		v.Check(*in.MinProtein >= 0 && *in.MinProtein <= 100, "min_protein", "must be between 0 and 100 (g per 100 g)")
	}
	if in.MaxKcal != nil {
		v.Check(*in.MaxKcal >= 0 && *in.MaxKcal <= 1000, "max_kcal", "must be between 0 and 1000 (kcal per 100 g)")
	}
	if in.Verification != "" {
		v.Check(slices.Contains(VerificationStates, in.Verification), "verification", "is not a valid status")
	}
	for _, a := range in.ExcludeAllergens {
		v.Check(slices.Contains(Allergens, a), "exclude_allergens", "contains an unknown allergen: "+a)
	}
	off := 0
	if in.Cursor != "" {
		raw, err := base64.RawURLEncoding.DecodeString(in.Cursor)
		var c cursor
		if err != nil || json.Unmarshal(raw, &c) != nil || c.Offset < 0 || c.Offset > 10000 {
			v.Add("cursor", "is invalid")
		}
		off = c.Offset
	}
	q := httpx.CleanText(in.Q, 80)
	tsq := PrefixTSQuery(q)
	if q != "" && tsq == "" {
		v.Add("q", "must contain letters or numbers")
	}
	v.Check(in.Sort != "relevance" || q != "", "sort", "relevance needs a search query")
	if err := v.Err(); err != nil {
		return Page{}, err
	}
	p := db.SearchCatalogueParams{
		Category: strPtr(in.Category), FoodType: strPtr(in.FoodType), Cuisine: strPtr(in.Cuisine),
		Country: strPtr(strings.ToUpper(in.Country)), Diet: strPtr(in.Diet), Ingredient: strPtr(httpx.CleanText(in.Ingredient, 60)),
		Verification: strPtr(in.Verification), ExcludeAllergens: in.ExcludeAllergens, Ids: in.IDs,
		PreparationMethod: strPtr(in.PreparationMethod), Attribute: strPtr(in.Attribute), MinProtein: in.MinProtein, MaxKcal: in.MaxKcal,
		WithNutritionOnly: in.WithNutritionOnly, IncludeArchived: in.IncludeArchived, Sort: in.Sort,
		Lim: int32(in.Limit + 1), Off: int32(off),
	}
	if q != "" {
		folded := Fold(q)
		p.Raw, p.Tsq = &folded, &tsq
	}
	if p.ExcludeAllergens == nil {
		p.ExcludeAllergens = []string{}
	}
	if p.Ids == nil {
		p.Ids = []uuid.UUID{}
	}
	var rows []db.SearchCatalogueRow
	var names map[string]string
	err := database.Together(s.Q,
		database.Into(&rows, func() ([]db.SearchCatalogueRow, error) { return s.Q.SearchCatalogue(ctx, p) }),
		database.Into(&names, func() (map[string]string, error) { return s.categoryNames(ctx) }))
	if err != nil {
		return Page{}, err
	}
	page := Page{Items: make([]Food, 0, len(rows))}
	if len(rows) > 0 {
		page.Total = int(rows[0].Total)
	}
	if len(rows) > in.Limit {
		raw, _ := json.Marshal(cursor{Offset: off + in.Limit})
		next := base64.RawURLEncoding.EncodeToString(raw)
		page.NextCursor = &next
		rows = rows[:in.Limit]
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	foods, err := s.Q.GetFoodsByIDs(ctx, ids)
	if err != nil {
		return Page{}, err
	}
	byID := make(map[uuid.UUID]db.Food, len(foods))
	for _, f := range foods {
		byID[f.ID] = f
	}
	ordered := make([]db.Food, 0, len(ids))
	for _, id := range ids {
		if f, ok := byID[id]; ok {
			ordered = append(ordered, f)
			page.Items = append(page.Items, ToFood(f, names))
		}
	}
	if in.ForUser != nil {
		if err := s.personalise(ctx, *in.ForUser, ordered, page.Items); err != nil {
			return Page{}, err
		}
	}
	return page, nil
}

// personalise adds the user's eligibility result and favourite flag to out (same order as fs).
func (s Service) personalise(ctx context.Context, userID uuid.UUID, fs []db.Food, out []Food) error {
	var el map[uuid.UUID]Eligibility
	var favs []uuid.UUID
	reads := []func() error{database.Into(&favs, func() ([]uuid.UUID, error) { return s.Q.ListFavouriteFoodIDs(ctx, userID) })}
	if s.Eligibility != nil {
		reads = append(reads, database.Into(&el, func() (map[uuid.UUID]Eligibility, error) { return s.Eligibility.Check(ctx, userID, fs) }))
	}
	if err := database.Together(s.Q, reads...); err != nil {
		return err
	}
	for i := range out {
		if s.Eligibility != nil {
			e := el[out[i].ID]
			out[i].Eligibility = &e
		}
		v := slices.Contains(favs, out[i].ID)
		out[i].IsFavourite = &v
	}
	return nil
}

// EligibilityFor evaluates up to 50 foods for one user; unknown or archived ids are reported as not found.
func (s Service) EligibilityFor(ctx context.Context, userID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]Eligibility, error) {
	if s.Eligibility == nil {
		return nil, errors.New("eligibility checker not configured")
	}
	fs, err := s.Q.GetFoodsByIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	fs = slices.DeleteFunc(fs, func(f db.Food) bool { return f.Status != "active" })
	return s.Eligibility.Check(ctx, userID, fs)
}

// Search is List with a required query; the first page is remembered as a recent search for the user.
func (s Service) Search(ctx context.Context, userID uuid.UUID, in Query) (Page, error) {
	q := httpx.CleanText(in.Q, 80)
	if q == "" {
		return Page{}, httpx.Validation(map[string]string{"q": "is required"})
	}
	page, err := s.List(ctx, in)
	if err != nil {
		return Page{}, err
	}
	if in.Cursor == "" {
		if err := s.Q.SaveRecentSearch(ctx, db.SaveRecentSearchParams{UserID: userID, Query: q, Normalised: strings.Join(tokens(q), " ")}); err != nil {
			return Page{}, err
		}
	}
	return page, nil
}

type RecentSearch struct {
	Query      string `json:"query"`
	SearchedAt string `json:"searched_at"`
}

func (s Service) Recent(ctx context.Context, userID uuid.UUID) ([]RecentSearch, error) {
	rows, err := s.Q.ListRecentSearches(ctx, db.ListRecentSearchesParams{UserID: userID, Limit: 10})
	if err != nil {
		return nil, err
	}
	out := make([]RecentSearch, 0, len(rows))
	for _, r := range rows {
		out = append(out, RecentSearch{Query: r.Query, SearchedAt: r.SearchedAt.UTC().Format("2006-01-02T15:04:05Z")})
	}
	return out, nil
}

func (s Service) ClearRecent(ctx context.Context, userID uuid.UUID) error {
	return s.Q.ClearRecentSearches(ctx, userID)
}

// popularityAge is how old the popularity counts may get.
const popularityAge = 6 * time.Hour

// RefreshPopularity is the job that recounts how many people eat each food.
func RefreshPopularity(q *db.Queries) func(context.Context) error {
	return func(ctx context.Context) error {
		_, err := q.RefreshFoodPopularity(ctx, time.Now().Add(-popularityAge))
		return err
	}
}

type PopularFood struct {
	Food
	Users int32 `json:"users"`
}

// Popular returns foods with real recent usage only (an empty list when there is none).
func (s Service) Popular(ctx context.Context, limit int) ([]PopularFood, error) {
	if limit <= 0 || limit > 30 {
		limit = 10
	}
	rows, err := s.Q.PopularFoods(ctx, int32(limit))
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.FoodID
	}
	var foods map[uuid.UUID]db.Food
	var names map[string]string
	err = database.Together(s.Q,
		database.Into(&foods, func() (map[uuid.UUID]db.Food, error) { return s.GetMany(ctx, ids) }),
		database.Into(&names, func() (map[string]string, error) { return s.categoryNames(ctx) }))
	if err != nil {
		return nil, err
	}
	out := make([]PopularFood, 0, len(rows))
	for _, r := range rows {
		if f, ok := foods[r.FoodID]; ok {
			out = append(out, PopularFood{Food: ToFood(f, names), Users: r.Users})
		}
	}
	return out, nil
}

func (s Service) Get(ctx context.Context, id uuid.UUID) (Food, error) {
	f, err := s.getRow(ctx, id, false)
	if err != nil {
		return Food{}, err
	}
	names, err := s.categoryNames(ctx)
	if err != nil {
		return Food{}, err
	}
	return ToFood(f, names), nil
}

func (s Service) getRow(ctx context.Context, id uuid.UUID, includeArchived bool) (db.Food, error) {
	f, err := s.Q.GetFood(ctx, id)
	if err != nil {
		if database.IsNotFound(err) {
			return db.Food{}, httpx.ErrNotFound
		}
		return db.Food{}, err
	}
	if f.Status != "active" && !includeArchived {
		return db.Food{}, httpx.ErrNotFound
	}
	return f, nil
}

// GetMany returns raw catalogue rows keyed by id (used by planning and validation).
func (s Service) GetMany(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]db.Food, error) {
	rows, err := s.Q.GetFoodsByIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]db.Food, len(rows))
	for _, r := range rows {
		out[r.ID] = r
	}
	return out, nil
}

// Detail returns the full record of a food.
func (s Service) Detail(ctx context.Context, id uuid.UUID, includeArchived bool) (FoodDetail, error) {
	return s.detail(ctx, id, includeArchived, nil)
}

// DetailFor returns the record behind the food detail screen: an active food with the user's own suitability result and
// favourite state.
func (s Service) DetailFor(ctx context.Context, userID, id uuid.UUID) (FoodDetail, error) {
	return s.detail(ctx, id, false, &userID)
}

func (s Service) detail(ctx context.Context, id uuid.UUID, includeArchived bool, forUser *uuid.UUID) (FoodDetail, error) {
	var f db.Food
	var names map[string]string
	var defs []nutrition.NutrientDef
	var ns []db.ListFoodNutrientsRow
	var sv []db.FoodServingSize
	var al []db.FoodAllergen
	var eff []db.ListEffectiveAllergensRow
	var attrs []db.FoodDietaryAttribute
	var trs []db.FoodTranslation
	var ings []db.ListFoodIngredientsRow
	var ims []db.FoodImage
	one := []uuid.UUID{id}
	err := database.Together(s.Q,
		database.Into(&f, func() (db.Food, error) { return s.getRow(ctx, id, includeArchived) }),
		database.Into(&names, func() (map[string]string, error) { return s.categoryNames(ctx) }),
		database.Into(&defs, func() ([]nutrition.NutrientDef, error) { return NutrientDefsFromDB(ctx, s.Q) }),
		database.Into(&ns, func() ([]db.ListFoodNutrientsRow, error) { return s.Q.ListFoodNutrients(ctx, one) }),
		database.Into(&sv, func() ([]db.FoodServingSize, error) { return s.Q.ListFoodServings(ctx, one) }),
		database.Into(&al, func() ([]db.FoodAllergen, error) { return s.Q.ListFoodAllergens(ctx, id) }),
		database.Into(&eff, func() ([]db.ListEffectiveAllergensRow, error) { return s.Q.ListEffectiveAllergens(ctx, one) }),
		database.Into(&attrs, func() ([]db.FoodDietaryAttribute, error) { return s.Q.ListFoodDietaryAttributes(ctx, one) }),
		database.Into(&trs, func() ([]db.FoodTranslation, error) { return s.Q.ListFoodTranslations(ctx, id) }),
		database.Into(&ings, func() ([]db.ListFoodIngredientsRow, error) { return s.Q.ListFoodIngredients(ctx, id) }),
		database.Into(&ims, func() ([]db.FoodImage, error) { return s.Q.ListFoodImages(ctx, id) }))
	if err != nil {
		return FoodDetail{}, err
	}
	d := FoodDetail{Food: ToFood(f, names), Nutrients: []NutrientValue{}, MissingNutrients: []string{}, Servings: []ServingOut{},
		AllergenDetails: []AllergenOut{}, DietaryAttributes: []AttributeOut{}, IngredientDetails: []IngredientOut{}, Images: []ImageOut{},
		Translations: []TranslationOut{},
		Sources:      []nutrition.Source{}, NutrientDefinitions: []NutrientDefOut{}}
	for _, def := range defs {
		d.NutrientDefinitions = append(d.NutrientDefinitions, NutrientDefOut{Code: def.Code, Name: def.Name, Unit: def.Unit})
	}
	have := map[string]bool{}
	sourceIDs := []uuid.UUID{}
	bases := map[string]bool{}
	for _, n := range ns {
		if n.VerificationStatus != "rejected" {
			have[n.NutrientCode] = true
			bases[n.Basis] = true
		}
		d.Nutrients = append(d.Nutrients, NutrientValue{Code: n.NutrientCode, Name: n.NutrientName, Unit: n.NutrientUnit, Amount: n.Amount,
			PerQuantity: n.PerQuantity, PerUnit: n.PerUnit, Basis: n.Basis, VerificationStatus: n.VerificationStatus,
			SourceID: n.DataSourceID, SourceReference: n.SourceReference, ReviewedAt: n.ReviewedAt})
		if !slices.Contains(sourceIDs, n.DataSourceID) {
			sourceIDs = append(sourceIDs, n.DataSourceID)
		}
	}
	for _, def := range defs {
		if !have[def.Code] {
			d.MissingNutrients = append(d.MissingNutrients, def.Code)
		}
	}
	for _, x := range sv {
		d.Servings = append(d.Servings, servingOut(x))
		if !slices.Contains(sourceIDs, x.DataSourceID) {
			sourceIDs = append(sourceIDs, x.DataSourceID)
		}
	}
	for _, a := range al {
		d.AllergenDetails = append(d.AllergenDetails, AllergenOut{Allergen: a.Allergen, Name: AllergenNames[a.Allergen], Presence: a.Presence,
			Notes: a.Notes, VerificationStatus: a.VerificationStatus})
	}
	for _, a := range eff {
		if a.Via == "" || slices.ContainsFunc(d.AllergenDetails, func(x AllergenOut) bool { return x.Allergen == a.Allergen }) {
			continue
		}
		via := a.Via
		d.AllergenDetails = append(d.AllergenDetails, AllergenOut{Allergen: a.Allergen, Name: AllergenNames[a.Allergen], Presence: a.Presence,
			VerificationStatus: "unverified", Via: &via})
	}
	for _, a := range attrs {
		name := AttributeNames[a.Attribute]
		if name == "" {
			name = strings.ReplaceAll(a.Attribute, "_", " ")
		}
		d.DietaryAttributes = append(d.DietaryAttributes, AttributeOut{Code: a.Attribute, Name: name, Value: a.Value, Basis: a.Basis,
			VerificationStatus: a.VerificationStatus})
	}
	for _, t := range trs {
		d.Translations = append(d.Translations, TranslationOut{LanguageCode: t.LanguageCode, Region: t.Region, DisplayName: t.DisplayName,
			AlternativeNames: t.AlternativeNames, Notes: t.Notes})
	}
	for _, i := range ings {
		d.IngredientDetails = append(d.IngredientDetails, IngredientOut{Position: i.Position, Name: i.Name, FoodID: i.IngredientFoodID,
			FoodSlug: i.IngredientFoodSlug, FoodName: i.IngredientFoodName, Quantity: i.Quantity, Unit: i.Unit, GramsPer100g: i.GramsPer100g, Notes: i.Notes})
	}
	for _, im := range ims {
		d.Images = append(d.Images, ImageOut{URL: im.Url, AltText: im.AltText, ImageType: im.ImageType, Source: im.Source,
			Attribution: im.Attribution, Licence: im.Licence, IsPrimary: im.IsPrimary})
	}
	var ms []db.FoodPreparationMethod
	reads := []func() error{database.Into(&d.Sources, func() ([]nutrition.Source, error) { return s.sources(ctx, sourceIDs) })}
	if f.PreparationMethod != nil {
		reads = append(reads, database.Into(&ms, func() ([]db.FoodPreparationMethod, error) { return s.Q.ListPreparationMethods(ctx) }))
	}
	mine := []Food{d.Food}
	if forUser != nil {
		reads = append(reads, func() error { return s.personalise(ctx, *forUser, []db.Food{f}, mine) })
	}
	if err := database.Together(s.Q, reads...); err != nil {
		return FoodDetail{}, err
	}
	d.Food = mine[0]
	for _, m := range ms {
		if m.Slug == *f.PreparationMethod {
			d.PreparationMethodDetail = &Named{Slug: m.Slug, Name: m.Name}
		}
	}
	d.Verification = summarise(f, bases, len(have))
	return d, nil
}

func summarise(f db.Food, bases map[string]bool, n int) Verification {
	v := Verification{Status: f.VerificationStatus, ReviewedAt: f.NutritionReviewedAt}
	switch {
	case n == 0:
		v.Basis = "none"
		v.Summary = "No reliable nutrition values yet. The food is listed so it can be found; its values are pending a trusted source."
		return v
	case len(bases) > 1:
		v.Basis = "mixed"
	default:
		for b := range bases {
			v.Basis = b
		}
	}
	switch {
	case v.Status == "incomplete":
		v.Summary = "Some core values (energy, protein, carbohydrate or fat) are missing, so totals for this food are incomplete."
	case v.Status == "rejected":
		v.Summary = "Core values were rejected in review and are not used."
	case v.Basis == "estimated" || v.Status == "estimated":
		v.Summary = "Estimated values from a typical recipe. Not yet reviewed by a nutrition professional."
	case v.Basis == "calculated":
		v.Summary = "Calculated from the listed ingredient quantities using database values. The recipe has not been reviewed."
	case v.Status == "verified":
		v.Summary = "Values match the cited food composition database record."
	case v.Status == "unverified":
		v.Summary = "Measured values from the closest available database record; their fit for this food is awaiting review."
	default:
		v.Summary = "Values have not been verified yet."
	}
	return v
}

func servingOut(x db.FoodServingSize) ServingOut {
	return ServingOut{ID: x.ID, Label: x.Label, Description: x.Description, VolumeML: x.VolumeMl, Quantity: x.Quantity, Unit: x.Unit, Grams: x.Grams, IsDefault: x.IsDefault,
		Basis: x.Basis, VerificationStatus: x.VerificationStatus, SourceID: x.DataSourceID, SourceReference: x.SourceReference}
}

func (s Service) sources(ctx context.Context, ids []uuid.UUID) ([]nutrition.Source, error) {
	out := []nutrition.Source{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := s.Q.GetDataSourcesByIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		src := nutrition.Source{ID: r.ID, Slug: r.Slug, Name: r.Name, Kind: r.Kind, Publisher: r.Publisher, Version: r.Version, URL: r.Url,
			Licence: r.Licence, Attribution: r.Attribution}
		if r.AccessDate != nil {
			d := r.AccessDate.Format("2006-01-02")
			src.AccessDate = &d
		}
		out = append(out, src)
	}
	return out, nil
}

// Servings lists a food's serving records and every unit it can be measured in.
func (s Service) Servings(ctx context.Context, id uuid.UUID) (ServingsResponse, error) {
	if _, err := s.getRow(ctx, id, false); err != nil {
		return ServingsResponse{}, err
	}
	data, err := s.LoadFoodData(ctx, []uuid.UUID{id})
	if err != nil {
		return ServingsResponse{}, err
	}
	sv, err := s.Q.ListFoodServings(ctx, []uuid.UUID{id})
	if err != nil {
		return ServingsResponse{}, err
	}
	out := ServingsResponse{FoodID: id, Servings: []ServingOut{}, Conversions: Conversions(data[id])}
	for _, x := range sv {
		out.Servings = append(out.Servings, servingOut(x))
	}
	return out, nil
}

// Conversions lists the units a food supports and their gram weights, using the engine's own rules.
func Conversions(f nutrition.FoodData) []Conversion {
	var out []Conversion
	units := nutrition.RequestUnits()
	for _, u := range units {
		g, how, warn, err := nutrition.ResolveGrams(f, nutrition.Item{FoodID: f.ID, Quantity: 1, Unit: u})
		if err != nil {
			continue
		}
		basis := "serving"
		switch {
		case nutrition.IsMassUnit(u):
			basis = "mass"
		case strings.Contains(how, "density"):
			basis = "density"
		}
		note := how
		if warn != nil {
			note = warn.Message
		}
		out = append(out, Conversion{Unit: u, GramsPerUnit: math.Round(g*100) / 100, Basis: basis, Note: note})
	}
	sort.SliceStable(out, func(i, j int) bool { return unitRank(out[i].Unit) < unitRank(out[j].Unit) })
	return out
}

func unitRank(u string) int {
	order := []string{"g", "kg", "oz", "lb", "ml", "l", "cup", "tbsp", "tsp", "fl_oz"}
	if i := slices.Index(order, u); i >= 0 {
		return i
	}
	return len(order)
}

// LoadFoodData assembles engine input for the given foods (archived foods included: old plans may use them).
func (s Service) LoadFoodData(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]nutrition.FoodData, error) {
	out := map[uuid.UUID]nutrition.FoodData{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := s.Q.GetFoodsByIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, f := range rows {
		out[f.ID] = nutrition.FoodData{ID: f.ID, Name: f.Name, Nutrients: map[string]nutrition.Value{}}
	}
	ns, err := s.Q.ListFoodNutrients(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, n := range ns {
		fd := out[n.FoodID]
		fd.Nutrients[n.NutrientCode] = nutrition.Value{Amount: n.Amount, PerQuantity: n.PerQuantity, PerUnit: n.PerUnit, Basis: n.Basis,
			VerificationStatus: n.VerificationStatus, SourceID: n.DataSourceID, SourceReference: n.SourceReference}
		out[n.FoodID] = fd
	}
	sv, err := s.Q.ListFoodServings(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, x := range sv {
		fd := out[x.FoodID]
		fd.Servings = append(fd.Servings, nutrition.Serving{ID: x.ID, Label: x.Label, Quantity: x.Quantity, Unit: x.Unit, Grams: x.Grams, IsDefault: x.IsDefault})
		out[x.FoodID] = fd
	}
	return out, nil
}

type CalculationResponse struct {
	nutrition.Result
	Sources []nutrition.Source `json:"sources"`
}

type RecipeResponse struct {
	nutrition.RecipeResult
	Sources []nutrition.Source `json:"sources"`
}

const maxItems = 100

func itemIDs(items []nutrition.Item) []uuid.UUID {
	ids := []uuid.UUID{}
	for _, it := range items {
		if !slices.Contains(ids, it.FoodID) {
			ids = append(ids, it.FoodID)
		}
	}
	return ids
}

func validateItems(items []nutrition.Item) error {
	if len(items) == 0 {
		return httpx.Validation(map[string]string{"items": "must contain at least one item"})
	}
	if len(items) > maxItems {
		return httpx.Validation(map[string]string{"items": fmt.Sprintf("must contain at most %d items", maxItems)})
	}
	v := httpx.NewValidator()
	for i, it := range items {
		if it.ServingID != nil && it.Unit != "" {
			v.Add(fmt.Sprintf("items[%d].unit", i), "give either unit or serving_id, not both")
		}
		if it.Unit != "" && !slices.Contains(nutrition.RequestUnits(), strings.ToLower(it.Unit)) {
			v.Add(fmt.Sprintf("items[%d].unit", i), "is not supported; use one of "+strings.Join(nutrition.RequestUnits(), ", "))
		}
	}
	return v.Err()
}

func engineError(err error) error {
	var ie *nutrition.ItemError
	if errors.As(err, &ie) {
		field := "recipe"
		if ie.Index >= 0 {
			field = fmt.Sprintf("items[%d]", ie.Index)
		}
		return httpx.Validation(map[string]string{field: ie.Message})
	}
	return err
}

func (s Service) Calculate(ctx context.Context, items []nutrition.Item) (CalculationResponse, error) {
	if err := validateItems(items); err != nil {
		return CalculationResponse{}, err
	}
	defs, data, err := s.engineInputs(ctx, items)
	if err != nil {
		return CalculationResponse{}, err
	}
	res, err := nutrition.CalculateItems(defs, items, data)
	if err != nil {
		return CalculationResponse{}, engineError(err)
	}
	srcs, err := s.sources(ctx, resultSources(res))
	if err != nil {
		return CalculationResponse{}, err
	}
	return CalculationResponse{Result: res, Sources: srcs}, nil
}

func (s Service) CalculateRecipe(ctx context.Context, in nutrition.RecipeInput) (RecipeResponse, error) {
	if err := validateItems(in.Items); err != nil {
		return RecipeResponse{}, err
	}
	v := httpx.NewValidator()
	v.Check(in.Servings > 0 && in.Servings <= 1000, "servings", "must be between 0 and 1000")
	if in.ScaleToServings != nil {
		v.Check(*in.ScaleToServings > 0 && *in.ScaleToServings <= 1000, "scale_to_servings", "must be between 0 and 1000")
	}
	if in.CookedWeightG != nil {
		v.Check(*in.CookedWeightG > 0 && *in.CookedWeightG <= 100000, "cooked_weight_g", "must be between 0 and 100000")
	}
	if err := v.Err(); err != nil {
		return RecipeResponse{}, err
	}
	defs, data, err := s.engineInputs(ctx, in.Items)
	if err != nil {
		return RecipeResponse{}, err
	}
	res, err := nutrition.CalculateRecipe(defs, in, data)
	if err != nil {
		return RecipeResponse{}, engineError(err)
	}
	srcs, err := s.sources(ctx, resultSources(res.Batch))
	if err != nil {
		return RecipeResponse{}, err
	}
	return RecipeResponse{RecipeResult: res, Sources: srcs}, nil
}

// FoodNutrition calculates one food for a quantity (default: one default serving).
func (s Service) FoodNutrition(ctx context.Context, id uuid.UUID, it nutrition.Item) (CalculationResponse, error) {
	if _, err := s.getRow(ctx, id, false); err != nil {
		return CalculationResponse{}, err
	}
	it.FoodID = id
	if it.Quantity == 0 && it.Unit == "" && it.ServingID == nil {
		data, err := s.LoadFoodData(ctx, []uuid.UUID{id})
		if err != nil {
			return CalculationResponse{}, err
		}
		it.Quantity, it.Unit = 100, "g"
		for _, sv := range data[id].Servings {
			if sv.IsDefault {
				sid := sv.ID
				it.Quantity, it.Unit, it.ServingID = 1, "", &sid
			}
		}
	}
	return s.Calculate(ctx, []nutrition.Item{it})
}

func (s Service) engineInputs(ctx context.Context, items []nutrition.Item) ([]nutrition.NutrientDef, map[uuid.UUID]nutrition.FoodData, error) {
	defs, err := NutrientDefsFromDB(ctx, s.Q)
	if err != nil {
		return nil, nil, err
	}
	data, err := s.LoadFoodData(ctx, itemIDs(items))
	if err != nil {
		return nil, nil, err
	}
	for i, it := range items {
		if _, ok := data[it.FoodID]; !ok {
			return nil, nil, httpx.Validation(map[string]string{fmt.Sprintf("items[%d].food_id", i): "is not a known food"})
		}
	}
	return defs, data, nil
}

func resultSources(r nutrition.Result) []uuid.UUID {
	ids := []uuid.UUID{}
	for _, it := range r.Items {
		for _, id := range it.SourceIDs {
			if !slices.Contains(ids, id) {
				ids = append(ids, id)
			}
		}
	}
	return ids
}
