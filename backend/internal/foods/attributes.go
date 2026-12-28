package foods

// Dietary attributes are checked against a food's ingredients, allergens and nutrients, never assigned from its
// name. Derived attributes are computed here; supplied ones are validated for conflicts (see AttributeConflict).

import (
	"slices"
	"strings"
)

// Known attribute codes. Others are allowed (lowercase codes) but are not derived or checked.
const (
	AttrVegan       = "vegan"
	AttrVegetarian  = "vegetarian"
	AttrPescatarian = "pescatarian"
	AttrHalal       = "halal"
	AttrGlutenFree  = "gluten_free"
	AttrDairyFree   = "dairy_free"
	AttrHighProtein = "high_protein"
)

// AttributeNames are display names for known attributes.
var AttributeNames = map[string]string{AttrVegan: "Vegan", AttrVegetarian: "Vegetarian", AttrPescatarian: "Pescatarian",
	AttrHalal: "Halal", AttrGlutenFree: "Gluten-free", AttrDairyFree: "Dairy-free", AttrHighProtein: "High protein"}

// derivedCodes are the attributes DeriveAttributes computes.
var derivedCodes = []string{AttrGlutenFree, AttrDairyFree, AttrHighProtein, AttrHalal}

// inheritedAttributes must hold for every linked ingredient when they hold for the dish.
var inheritedAttributes = []string{AttrVegan, AttrVegetarian, AttrPescatarian, AttrHalal, AttrGlutenFree, AttrDairyFree}

// Ingredient words that rule an attribute out. Matched as whole words in ingredient names (and their plurals).
var (
	meatWords = []string{"chicken", "beef", "goat", "pork", "turkey", "meat", "mutton", "lamb", "ponmo", "kpomo", "shaki", "tripe",
		"liver", "kidney", "bacon", "ham", "sausage", "snail", "gizzard", "assorted", "cow leg", "cow foot", "cow tail", "cow meat", "suya", "duck", "gelatin", "lard"}
	fishWords = []string{"fish", "crayfish", "stockfish", "shrimp", "prawn", "tilapia", "catfish", "mackerel", "sardine", "salmon",
		"herring", "tuna", "cod", "periwinkle", "crab", "lobster", "anchovy", "seafood"}
	otherAnimalWords = []string{"egg", "milk", "cheese", "butter", "cream", "yoghurt", "yogurt", "honey", "ghee", "whey", "custard"}
	haramWords       = []string{"pork", "bacon", "ham", "lard", "gelatin", "alcohol", "wine", "beer", "rum", "gin", "brandy"}
)

func boolp(b bool) *bool { return &b }

// ingredientText is every ingredient name, lowercased with punctuation as spaces, padded for whole-word matching.
func ingredientText(in FoodInput) string {
	names := make([]string, 0, len(in.Ingredients))
	for _, i := range in.Ingredients {
		names = append(names, i.Name)
	}
	b := []rune{' '}
	for _, c := range strings.ToLower(strings.Join(names, " | ")) {
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c > 127 {
			b = append(b, c)
		} else {
			b = append(b, ' ')
		}
	}
	return strings.Join(strings.Fields(string(b)), " ")
}

func mentions(text string, words []string) string {
	t := " " + text + " "
	for _, w := range words {
		for _, v := range []string{w, w + "s", w + "es"} {
			if strings.Contains(t, " "+v+" ") {
				return w
			}
		}
	}
	return ""
}

func hasAllergen(in FoodInput, codes ...string) bool {
	return slices.ContainsFunc(in.Allergens, func(a AllergenInput) bool { return slices.Contains(codes, a.Allergen) })
}

// AttributeConflict explains why a food cannot carry attribute code (true); empty when it can.
func AttributeConflict(in FoodInput, code string) string {
	text := ingredientText(in)
	switch code {
	case AttrVegan:
		if hasAllergen(in, "milk", "egg", "fish", "shellfish") {
			return "cannot be vegan: it lists an animal allergen (milk, egg, fish or shellfish)"
		}
		if w := mentions(text, append(append(slices.Clone(meatWords), fishWords...), otherAnimalWords...)); w != "" {
			return "cannot be vegan: the ingredients include " + w
		}
	case AttrVegetarian:
		if hasAllergen(in, "fish", "shellfish") {
			return "cannot be vegetarian: it lists fish or shellfish"
		}
		if w := mentions(text, append(slices.Clone(meatWords), fishWords...)); w != "" {
			return "cannot be vegetarian: the ingredients include " + w
		}
	case AttrPescatarian:
		if w := mentions(text, meatWords); w != "" {
			return "cannot be pescatarian: the ingredients include " + w
		}
	case AttrHalal:
		if w := mentions(text, haramWords); w != "" {
			return "cannot be halal: the ingredients include " + w
		}
	case AttrGlutenFree:
		if in.AllergenStatus == "incomplete" {
			return "cannot be marked gluten-free while its allergen information is incomplete"
		}
		if hasAllergen(in, "wheat_gluten") {
			return "cannot be gluten-free: it lists wheat/gluten"
		}
	case AttrDairyFree:
		if in.AllergenStatus == "incomplete" {
			return "cannot be marked dairy-free while its allergen information is incomplete"
		}
		if hasAllergen(in, "milk") {
			return "cannot be dairy-free: it lists milk"
		}
	case AttrHighProtein:
		if !proteinRich(in) {
			return "is not high protein: protein must provide at least 20% of energy (needs energy and protein values)"
		}
	}
	return ""
}

// proteinRich applies the common "high protein" claim rule: protein provides at least 20% of the energy.
func proteinRich(in FoodInput) bool {
	var kcal, protein float64
	var hasK, hasP bool
	for _, n := range in.Nutrients {
		if n.VerificationStatus == "rejected" || n.PerQuantity <= 0 {
			continue
		}
		switch n.Code {
		case "energy_kcal":
			kcal, hasK = n.Amount*100/n.PerQuantity, true
		case "protein":
			protein, hasP = n.Amount*100/n.PerQuantity, true
		}
	}
	return hasK && hasP && kcal > 0 && protein*4 >= 0.2*kcal
}

// DeriveAttributes computes what the record itself supports:
//   - gluten_free / dairy_free from the allergen list, only when allergen information is not incomplete;
//   - high_protein from energy and protein values;
//   - halal for foods already established as vegetarian, or pescatarian with no haram ingredient words.
//
// vegan / vegetarian / pescatarian are not derived from names: they come from the curator or importer and are
// then checked against ingredients and allergens.
func DeriveAttributes(in FoodInput) []AttributeInput {
	var out []AttributeInput
	add := func(code string, v bool) {
		out = append(out, AttributeInput{Code: code, Value: boolp(v), Basis: "derived", VerificationStatus: "unverified"})
	}
	if in.AllergenStatus != "incomplete" && in.AllergenStatus != "" {
		add(AttrGlutenFree, !hasAllergen(in, "wheat_gluten"))
		add(AttrDairyFree, !hasAllergen(in, "milk"))
	}
	if hasCore(in) {
		add(AttrHighProtein, proteinRich(in))
	}
	value := func(code string) (bool, bool) {
		for _, a := range in.DietaryAttributes {
			if a.Code == code && a.Value != nil {
				return *a.Value, true
			}
		}
		return false, false
	}
	veg, vegKnown := value(AttrVegetarian)
	pesc, pescKnown := value(AttrPescatarian)
	if (vegKnown && veg) || (pescKnown && pesc) {
		add(AttrHalal, mentions(ingredientText(in), haramWords) == "")
	}
	return out
}

func hasCore(in FoodInput) bool {
	n := 0
	for _, x := range in.Nutrients {
		if x.VerificationStatus != "rejected" && slices.Contains([]string{"energy_kcal", "protein", "carbohydrate", "fat"}, x.Code) {
			n++
		}
	}
	return n == 4
}

// MergeAttributes keeps every supplied attribute and adds derived ones that were not supplied, sorted by code.
func MergeAttributes(supplied, derived []AttributeInput) []AttributeInput {
	out := slices.Clone(supplied)
	for _, d := range derived {
		if !slices.ContainsFunc(out, func(a AttributeInput) bool { return a.Code == d.Code }) {
			out = append(out, d)
		}
	}
	slices.SortFunc(out, func(a, b AttributeInput) int { return strings.Compare(a.Code, b.Code) })
	return out
}

// DietAttributesFor turns the seed's curated animal-ingredient class into explicit diet attributes.
func DietAttributesFor(animal string) []AttributeInput {
	set := func(vegan, vegetarian, pescatarian bool) []AttributeInput {
		return []AttributeInput{
			{Code: AttrPescatarian, Value: boolp(pescatarian), Basis: "derived", VerificationStatus: "unverified"},
			{Code: AttrVegan, Value: boolp(vegan), Basis: "derived", VerificationStatus: "unverified"},
			{Code: AttrVegetarian, Value: boolp(vegetarian), Basis: "derived", VerificationStatus: "unverified"},
		}
	}
	switch animal {
	case "none":
		return set(true, true, true)
	case "dairy_egg":
		return set(false, true, true)
	case "fish":
		return set(false, false, true)
	case "poultry", "meat":
		return set(false, false, false)
	}
	return nil
}

// DietTagsFromAttributes mirrors RefreshFoodSummary: the user diet types a food is compatible with.
func DietTagsFromAttributes(attrs []AttributeInput) []string {
	is := func(code string) bool {
		return slices.ContainsFunc(attrs, func(a AttributeInput) bool { return a.Code == code && a.Value != nil && *a.Value })
	}
	switch {
	case is(AttrVegan):
		return []string{"flexitarian", "omnivore", "other", "pescatarian", "vegan", "vegetarian"}
	case is(AttrVegetarian):
		return []string{"flexitarian", "omnivore", "other", "pescatarian", "vegetarian"}
	case is(AttrPescatarian):
		return []string{"flexitarian", "omnivore", "other", "pescatarian"}
	}
	return []string{"flexitarian", "omnivore", "other"}
}
