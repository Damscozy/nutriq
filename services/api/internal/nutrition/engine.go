package nutrition

// The calculation engine (ADR-007). It is pure, deterministic Go: no I/O, no AI, no randomness, no map-order
// dependence. Callers load food data from the catalogue and pass it in; the engine converts portions to grams
// using food-specific serving records, scales per-reference values, aggregates, and reports every gap it finds.

import (
	"fmt"
	"math"
	"slices"
	"sort"
	"strings"

	"github.com/google/uuid"
)

// NutrientDef mirrors a row of the `nutrients` table.
type NutrientDef struct {
	Code  string `json:"code"`
	Name  string `json:"name"`
	Unit  string `json:"unit"`
	Sort  int    `json:"-"`
	Core  bool   `json:"-"`
	FDCID int    `json:"-"`
}

// DefaultNutrients is the tracked set; the migration seeds the same rows (an integration test keeps them equal).
var DefaultNutrients = []NutrientDef{
	{"energy_kcal", "Energy", "kcal", 10, true, 1008},
	{"protein", "Protein", "g", 20, true, 1003},
	{"carbohydrate", "Carbohydrate", "g", 30, true, 1005},
	{"fat", "Total fat", "g", 40, true, 1004},
	{"saturated_fat", "Saturated fat", "g", 50, false, 1258},
	{"monounsaturated_fat", "Monounsaturated fat", "g", 52, false, 1292},
	{"polyunsaturated_fat", "Polyunsaturated fat", "g", 54, false, 1293},
	{"fibre", "Fibre", "g", 60, false, 1079},
	{"sugars", "Sugars", "g", 70, false, 2000},
	{"sodium", "Sodium", "mg", 80, false, 1093},
	{"potassium", "Potassium", "mg", 90, false, 1092},
	{"calcium", "Calcium", "mg", 100, false, 1087},
	{"iron", "Iron", "mg", 110, false, 1089},
	{"magnesium", "Magnesium", "mg", 112, false, 1090},
	{"zinc", "Zinc", "mg", 114, false, 1095},
	{"phosphorus", "Phosphorus", "mg", 116, false, 1091},
	{"vitamin_a", "Vitamin A (RAE)", "µg", 120, false, 1106},
	{"vitamin_c", "Vitamin C", "mg", 130, false, 1162},
	{"vitamin_d", "Vitamin D", "µg", 140, false, 1114},
	{"vitamin_e", "Vitamin E (alpha-tocopherol)", "mg", 145, false, 1109},
	{"vitamin_b12", "Vitamin B12", "µg", 150, false, 1178},
	{"folate", "Folate (DFE)", "µg", 155, false, 1190},
}

// Value is one nutrient amount per reference quantity, with its provenance.
type Value struct {
	Amount             float64
	PerQuantity        float64 // usually 100
	PerUnit            string  // "g" or "ml"
	Basis              string  // measured | label | calculated | estimated
	VerificationStatus string  // verified | estimated | unverified (rejected values are never passed in)
	SourceID           uuid.UUID
	SourceReference    *string
}

// Serving is a food-specific portion: Quantity Unit weighs Grams (e.g. 1 cup = 158 g).
type Serving struct {
	ID        uuid.UUID
	Label     string
	Quantity  float64
	Unit      string
	Grams     float64
	IsDefault bool
}

// Source is the attribution carried through to results.
type Source struct {
	ID          uuid.UUID `json:"id"`
	Slug        string    `json:"slug"`
	Name        string    `json:"name"`
	Kind        string    `json:"kind"`
	Publisher   *string   `json:"publisher"`
	Version     *string   `json:"version"`
	URL         *string   `json:"url"`
	Licence     *string   `json:"licence"`
	Attribution *string   `json:"attribution"`
	AccessDate  *string   `json:"access_date"`
}

// FoodData is everything the engine needs about one food.
type FoodData struct {
	ID        uuid.UUID
	Name      string
	Nutrients map[string]Value
	Servings  []Serving
}

// Item asks for Quantity of Unit of a food, or Quantity of a specific serving when ServingID is set.
type Item struct {
	FoodID    uuid.UUID  `json:"food_id"`
	Quantity  float64    `json:"quantity"`
	Unit      string     `json:"unit,omitempty"`
	ServingID *uuid.UUID `json:"serving_id,omitempty"`
}

type Amount struct {
	Code               string  `json:"code"`
	Name               string  `json:"name"`
	Unit               string  `json:"unit"`
	Amount             float64 `json:"amount"`
	Basis              string  `json:"basis,omitempty"`
	VerificationStatus string  `json:"verification_status,omitempty"`
	// Complete is false on a total when at least one item had no value for this nutrient.
	Complete      *bool `json:"complete,omitempty"`
	MissingItems  int   `json:"missing_items,omitempty"`
	raw           float64
	contributions int
}

// Raw is the unrounded amount (for storing calculated values; display uses Amount).
func (a Amount) Raw() float64 { return a.raw }

// CalculationMethod documents how every result is produced; it is returned with each calculation.
const CalculationMethod = "Each nutrient for an item = value per 100 g × portion grams ÷ 100, using the food's stored values. " +
	"Portions convert to grams with universal mass factors or the food's own serving and volume records. Totals are " +
	"summed from unrounded item values and rounded once (energy to 1 kcal, everything else to 0.1). Missing values are " +
	"reported, never counted as zero."

type ItemResult struct {
	FoodID     uuid.UUID   `json:"food_id"`
	Name       string      `json:"name"`
	Quantity   float64     `json:"quantity"`
	Unit       string      `json:"unit"`
	ServingID  *uuid.UUID  `json:"serving_id"`
	Grams      float64     `json:"grams"`
	Conversion string      `json:"conversion"`
	Nutrients  []Amount    `json:"nutrients"`
	Missing    []string    `json:"missing_nutrients"`
	Verified   bool        `json:"all_values_verified"`
	SourceIDs  []uuid.UUID `json:"source_ids"`
}

type Warning struct {
	Code     string     `json:"code"`
	Message  string     `json:"message"`
	FoodID   *uuid.UUID `json:"food_id,omitempty"`
	Nutrient string     `json:"nutrient,omitempty"`
}

type Result struct {
	Items      []ItemResult `json:"items"`
	Totals     []Amount     `json:"totals"`
	TotalGrams float64      `json:"total_grams"`
	Complete   bool         `json:"complete"`
	Verified   bool         `json:"all_values_verified"`
	Warnings   []Warning    `json:"warnings"`
	Method     string       `json:"calculation_method"`
}

// Unit families. Mass and volume conversions inside a family are universal; crossing from volume to mass needs a
// food-specific density, and count units (piece, slice, bowl, ...) need a food-specific serving record.
var massUnits = map[string]float64{"mg": 0.001, "g": 1, "kg": 1000, "oz": 28.349523125, "lb": 453.59237}
var volumeUnits = map[string]float64{"ml": 1, "l": 1000, "cup": 236.5882365, "tbsp": 14.78676478125, "tsp": 4.92892159375, "fl_oz": 29.5735295625}
var countUnits = []string{"piece", "slice", "serving", "bowl", "plate", "wrap", "ball", "stick", "handful", "fillet", "tin", "wedge"}

// ServingUnits are the units a food_serving_sizes row may use.
func ServingUnits() []string {
	out := []string{"g", "ml"}
	for u := range volumeUnits {
		if u != "ml" && u != "l" {
			out = append(out, u)
		}
	}
	out = append(out, countUnits...)
	sort.Strings(out)
	return out
}

// RequestUnits are the units a calculation may ask for.
func RequestUnits() []string {
	out := []string{}
	for u := range massUnits {
		out = append(out, u)
	}
	for u := range volumeUnits {
		out = append(out, u)
	}
	out = append(out, countUnits...)
	sort.Strings(out)
	return out
}

func IsMassUnit(u string) bool   { _, ok := massUnits[u]; return ok }
func IsVolumeUnit(u string) bool { _, ok := volumeUnits[u]; return ok }
func IsCountUnit(u string) bool  { return slices.Contains(countUnits, u) }

// MlPerUnit returns millilitres in one volume unit.
func MlPerUnit(u string) (float64, bool) { v, ok := volumeUnits[u]; return v, ok }

// Density returns grams per millilitre derived from the food's volume servings (preferring a plain "cup"/"ml"
// record over qualified ones such as "cup, chopped"), or false when the food has none.
func Density(f FoodData) (float64, *Serving, bool) {
	var best *Serving
	for i := range f.Servings {
		s := &f.Servings[i]
		if !IsVolumeUnit(s.Unit) {
			continue
		}
		if best == nil || plainLabel(s) && !plainLabel(best) {
			best = s
		}
	}
	if best == nil {
		return 0, nil, false
	}
	ml, _ := MlPerUnit(best.Unit)
	return best.Grams / (best.Quantity * ml), best, true
}

// plainLabel is true for a serving whose label is just "<qty> <unit>" (optionally with a parenthetical such as
// "1 cup (8 fl oz)"), as opposed to a qualified measure like "1 cup, chopped" or "1 cup slices".
func plainLabel(s *Serving) bool {
	word := strings.ReplaceAll(s.Unit, "_", " ")
	rest := strings.TrimSpace(strings.TrimLeft(strings.ToLower(s.Label), "0123456789./½¼¾ "))
	return rest == word || strings.HasPrefix(rest, word+" (")
}

const MaxItemGrams = 20000 // 20 kg in one item is almost certainly an input error

// ResolveGrams converts an item to grams, with a human-readable note on how.
func ResolveGrams(f FoodData, it Item) (float64, string, *Warning, error) {
	if math.IsNaN(it.Quantity) || math.IsInf(it.Quantity, 0) || it.Quantity <= 0 {
		return 0, "", nil, fmt.Errorf("quantity must be greater than 0")
	}
	if it.ServingID != nil {
		for _, s := range f.Servings {
			if s.ID == *it.ServingID {
				g := it.Quantity * s.Grams
				return g, fmt.Sprintf("%s × %s (%s g each)", trim(it.Quantity), s.Label, trim(s.Grams)), nil, nil
			}
		}
		return 0, "", nil, fmt.Errorf("serving does not belong to this food")
	}
	u := strings.ToLower(strings.TrimSpace(it.Unit))
	if u == "" {
		u = "g"
	}
	if g, ok := massUnits[u]; ok {
		return it.Quantity * g, fmt.Sprintf("%s %s", trim(it.Quantity), u), nil, nil
	}
	if ml, ok := volumeUnits[u]; ok {
		// An exact food-specific record for this unit wins over a density derived from another unit.
		if s := pickServing(f, u, true); s != nil {
			g := it.Quantity * s.Grams / s.Quantity
			return g, fmt.Sprintf("%s %s at %s g per %s %s", trim(it.Quantity), u, trim(s.Grams), trim(s.Quantity), u), nil, nil
		}
		d, ref, ok := Density(f)
		if !ok {
			return 0, "", nil, fmt.Errorf("%s has no volume measurement, so %s cannot be converted to grams; use grams or one of its servings", f.Name, u)
		}
		g := it.Quantity * ml * d
		return g, fmt.Sprintf("%s %s via density from \"%s\" (%s g)", trim(it.Quantity), u, ref.Label, trim(ref.Grams)), nil, nil
	}
	if IsCountUnit(u) {
		var matches []Serving
		for _, s := range f.Servings {
			if s.Unit == u {
				matches = append(matches, s)
			}
		}
		if len(matches) == 0 {
			return 0, "", nil, fmt.Errorf("%s has no \"%s\" serving record; use grams or one of its servings", f.Name, u)
		}
		s := pickServing(f, u, false)
		g := it.Quantity * s.Grams / s.Quantity
		var w *Warning
		if len(matches) > 1 {
			id := f.ID
			w = &Warning{Code: "ASSUMED_SERVING", FoodID: &id,
				Message: fmt.Sprintf("%s has several \"%s\" sizes; \"%s\" (%s g) was used. Pick a serving to be exact.", f.Name, u, s.Label, trim(s.Grams))}
		}
		return g, fmt.Sprintf("%s %s at %s g per %s", trim(it.Quantity), u, trim(s.Grams/s.Quantity), u), w, nil
	}
	return 0, "", nil, fmt.Errorf("unit %q is not supported", it.Unit)
}

// pickServing chooses deterministically among servings of one unit: the default, then a plain label (when
// preferPlain), then the lowest sort position (slice order).
func pickServing(f FoodData, unit string, preferPlain bool) *Serving {
	var best *Serving
	for i := range f.Servings {
		s := &f.Servings[i]
		if s.Unit != unit {
			continue
		}
		if preferPlain && !plainLabel(s) {
			continue
		}
		if best == nil || s.IsDefault && !best.IsDefault {
			best = s
		}
	}
	if best == nil && !preferPlain {
		return nil
	}
	return best
}

func trim(v float64) string {
	s := fmt.Sprintf("%.2f", v)
	s = strings.TrimRight(strings.TrimRight(s, "0"), ".")
	return s
}

// Round rounds for display: energy to whole kcal, everything else to 0.1 (micronutrients in µg/mg to 0.1 too).
func Round(code string, v float64) float64 {
	if code == "energy_kcal" {
		return math.Round(v)
	}
	return math.Round(v*10) / 10
}

// ItemError is a per-item validation failure (422 with details keyed items[i]).
type ItemError struct {
	Index   int
	Message string
}

func (e *ItemError) Error() string { return fmt.Sprintf("items[%d]: %s", e.Index, e.Message) }

// CalculateItems computes per-item and total nutrients. Totals are summed from unrounded item values and rounded
// once, so results do not depend on item order beyond floating-point associativity (items are summed in the
// given order, which is itself deterministic for a request).
func CalculateItems(defs []NutrientDef, items []Item, foods map[uuid.UUID]FoodData) (Result, error) {
	defs = sortedDefs(defs)
	res := Result{Items: make([]ItemResult, 0, len(items)), Warnings: []Warning{}, Complete: true, Verified: true, Method: CalculationMethod}
	totals := make([]Amount, len(defs))
	for i, d := range defs {
		totals[i] = Amount{Code: d.Code, Name: d.Name, Unit: d.Unit}
	}
	estimated, unverified := 0, 0
	for idx, it := range items {
		f, ok := foods[it.FoodID]
		if !ok {
			return Result{}, &ItemError{idx, "food not found"}
		}
		grams, how, warn, err := ResolveGrams(f, it)
		if err != nil {
			return Result{}, &ItemError{idx, err.Error()}
		}
		if grams > MaxItemGrams {
			return Result{}, &ItemError{idx, fmt.Sprintf("portion is %s g; the maximum for one item is %d g", trim(grams), MaxItemGrams)}
		}
		if warn != nil {
			res.Warnings = append(res.Warnings, *warn)
		}
		unit := it.Unit
		if it.ServingID != nil {
			unit = "serving"
		} else if unit == "" {
			unit = "g"
		}
		ir := ItemResult{FoodID: f.ID, Name: f.Name, Quantity: it.Quantity, Unit: unit, ServingID: it.ServingID,
			Grams: math.Round(grams*10) / 10, Conversion: how, Nutrients: []Amount{}, Missing: []string{}, Verified: true, SourceIDs: []uuid.UUID{}}
		for i, d := range defs {
			v, ok := f.Nutrients[d.Code]
			if !ok || v.VerificationStatus == "rejected" {
				ir.Missing = append(ir.Missing, d.Code)
				totals[i].MissingItems++
				continue
			}
			ref := v.PerQuantity
			if ref <= 0 {
				ref = 100
			}
			if v.PerUnit == "ml" {
				// Values per volume need a density to apply to a gram portion.
				dens, _, ok := Density(f)
				if !ok {
					ir.Missing = append(ir.Missing, d.Code)
					totals[i].MissingItems++
					continue
				}
				ref = ref * dens
			}
			raw := v.Amount * grams / ref
			ir.Nutrients = append(ir.Nutrients, Amount{Code: d.Code, Name: d.Name, Unit: d.Unit, Amount: Round(d.Code, raw),
				Basis: v.Basis, VerificationStatus: v.VerificationStatus})
			totals[i].raw += raw
			totals[i].contributions++
			if v.VerificationStatus != "verified" {
				ir.Verified = false
			}
			if !slices.Contains(ir.SourceIDs, v.SourceID) {
				ir.SourceIDs = append(ir.SourceIDs, v.SourceID)
			}
		}
		if len(ir.Nutrients) == 0 {
			ir.Verified = false
			id := f.ID
			res.Warnings = append(res.Warnings, Warning{Code: "NO_NUTRITION_DATA", FoodID: &id,
				Message: fmt.Sprintf("No nutrition data is available for %s yet, so it adds nothing to the totals.", f.Name)})
		}
		for _, a := range ir.Nutrients {
			if a.Basis == "estimated" {
				estimated++
				break
			}
		}
		if !ir.Verified && len(ir.Nutrients) > 0 {
			unverified++
		}
		if !ir.Verified {
			res.Verified = false
		}
		res.TotalGrams += grams
		res.Items = append(res.Items, ir)
	}
	res.TotalGrams = math.Round(res.TotalGrams*10) / 10
	for i := range totals {
		t := &totals[i]
		if t.contributions == 0 {
			// Nobody had this nutrient: report it as missing rather than as a misleading zero.
			res.Complete = false
			continue
		}
		complete := t.MissingItems == 0
		t.Complete = &complete
		t.Amount = Round(t.Code, t.raw)
		if !complete {
			res.Complete = false
			res.Warnings = append(res.Warnings, Warning{Code: "PARTIAL_TOTAL", Nutrient: t.Code,
				Message: fmt.Sprintf("%s total is partial: %d of %d items have no %s value.", t.Name, t.MissingItems, len(items), strings.ToLower(t.Name))})
		}
		res.Totals = append(res.Totals, *t)
	}
	if res.Totals == nil {
		res.Totals = []Amount{}
	}
	for _, d := range defs {
		if !slices.ContainsFunc(res.Totals, func(a Amount) bool { return a.Code == d.Code }) {
			res.Warnings = append(res.Warnings, Warning{Code: "NUTRIENT_UNAVAILABLE", Nutrient: d.Code,
				Message: fmt.Sprintf("No item has a %s value, so it is not reported.", strings.ToLower(d.Name))})
		}
	}
	if estimated > 0 {
		res.Warnings = append(res.Warnings, Warning{Code: "ESTIMATED_VALUES",
			Message: fmt.Sprintf("%d item(s) use estimated values that have not been verified by a nutrition professional.", estimated)})
	} else if unverified > 0 {
		res.Warnings = append(res.Warnings, Warning{Code: "UNVERIFIED_VALUES",
			Message: fmt.Sprintf("%d item(s) use values that are not yet verified.", unverified)})
	}
	return res, nil
}

func sortedDefs(defs []NutrientDef) []NutrientDef {
	out := slices.Clone(defs)
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Sort != out[j].Sort {
			return out[i].Sort < out[j].Sort
		}
		return out[i].Code < out[j].Code
	})
	return out
}

// RecipeInput describes a recipe batch: its ingredients, how many servings it yields, and optionally the finished
// weight (cooked_weight_g, measured) or a documented yield factor (finished weight ÷ raw ingredient weight) to
// express values per 100 g of the finished dish, and a serving count to scale to. Cooking changes water content,
// so without either one per-100 g values are based on raw weight and flagged.
type RecipeInput struct {
	Items           []Item   `json:"items"`
	Servings        float64  `json:"servings"`
	CookedWeightG   *float64 `json:"cooked_weight_g,omitempty"`
	YieldFactor     *float64 `json:"yield_factor,omitempty"`
	ScaleToServings *float64 `json:"scale_to_servings,omitempty"`
}

// RecipeMethod documents recipe calculations.
const RecipeMethod = "Recipe total = sum of each ingredient's contribution (see calculation_method). Per serving = total ÷ servings. " +
	"Per 100 g = total × 100 ÷ finished weight, where finished weight is the measured cooked weight, or raw ingredient " +
	"weight × yield factor, or (flagged) the raw ingredient weight."

type ScaledItem struct {
	Index     int        `json:"index"`
	FoodID    uuid.UUID  `json:"food_id"`
	Quantity  float64    `json:"quantity"`
	Unit      string     `json:"unit"`
	ServingID *uuid.UUID `json:"serving_id"`
	Grams     float64    `json:"grams"`
}

type RecipeResult struct {
	Batch       Result       `json:"batch"`
	Servings    float64      `json:"servings"`
	PerServing  []Amount     `json:"per_serving"`
	Per100g     []Amount     `json:"per_100g"`
	Per100gBase string       `json:"per_100g_basis"` // cooked_weight | yield_factor | raw_ingredient_weight
	FinishedG   float64      `json:"finished_weight_g"`
	Scaled      *RecipeScale `json:"scaled,omitempty"`
	Warnings    []Warning    `json:"warnings"`
	Method      string       `json:"calculation_method"`
}

type RecipeScale struct {
	Servings float64      `json:"servings"`
	Factor   float64      `json:"factor"`
	Items    []ScaledItem `json:"items"`
	Totals   []Amount     `json:"totals"`
}

// CalculateRecipe aggregates ingredients into a recipe and derives per-serving and per-100 g values.
func CalculateRecipe(defs []NutrientDef, in RecipeInput, foods map[uuid.UUID]FoodData) (RecipeResult, error) {
	if in.Servings <= 0 || math.IsNaN(in.Servings) || math.IsInf(in.Servings, 0) {
		return RecipeResult{}, &ItemError{-1, "servings must be greater than 0"}
	}
	batch, err := CalculateItems(defs, in.Items, foods)
	if err != nil {
		return RecipeResult{}, err
	}
	out := RecipeResult{Batch: batch, Servings: in.Servings, Warnings: slices.Clone(batch.Warnings), Method: RecipeMethod}
	out.PerServing = scaleTotals(batch.Totals, 1/in.Servings)
	weight := batch.TotalGrams
	out.Per100gBase = "raw_ingredient_weight"
	if in.CookedWeightG != nil && in.YieldFactor != nil {
		return RecipeResult{}, &ItemError{-1, "give cooked_weight_g or yield_factor, not both"}
	}
	if in.CookedWeightG != nil {
		if *in.CookedWeightG <= 0 || math.IsNaN(*in.CookedWeightG) || math.IsInf(*in.CookedWeightG, 0) {
			return RecipeResult{}, &ItemError{-1, "cooked_weight_g must be greater than 0"}
		}
		weight = *in.CookedWeightG
		out.Per100gBase = "cooked_weight"
	} else if in.YieldFactor != nil {
		if *in.YieldFactor <= 0 || *in.YieldFactor > 10 || math.IsNaN(*in.YieldFactor) {
			return RecipeResult{}, &ItemError{-1, "yield_factor must be between 0 and 10"}
		}
		weight = batch.TotalGrams * *in.YieldFactor
		out.Per100gBase = "yield_factor"
	} else {
		out.Warnings = append(out.Warnings, Warning{Code: "RAW_WEIGHT_BASIS",
			Message: "Per-100 g values use the raw ingredient weight because no cooked weight was given; water lost or absorbed in cooking is not accounted for."})
	}
	out.FinishedG = math.Round(weight*10) / 10
	if weight > 0 {
		out.Per100g = scaleTotals(batch.Totals, 100/weight)
	} else {
		out.Per100g = []Amount{}
	}
	if in.ScaleToServings != nil {
		if *in.ScaleToServings <= 0 {
			return RecipeResult{}, &ItemError{-1, "scale_to_servings must be greater than 0"}
		}
		factor := *in.ScaleToServings / in.Servings
		sc := &RecipeScale{Servings: *in.ScaleToServings, Factor: factor, Items: []ScaledItem{}, Totals: scaleTotals(batch.Totals, factor)}
		for i, it := range in.Items {
			sc.Items = append(sc.Items, ScaledItem{Index: i, FoodID: it.FoodID, Quantity: math.Round(it.Quantity*factor*1000) / 1000,
				Unit: batch.Items[i].Unit, ServingID: it.ServingID, Grams: math.Round(batch.Items[i].Grams*factor*10) / 10})
		}
		out.Scaled = sc
	}
	return out, nil
}

func scaleTotals(ts []Amount, f float64) []Amount {
	out := make([]Amount, 0, len(ts))
	for _, t := range ts {
		s := t
		s.raw = t.raw * f
		s.Amount = Round(t.Code, s.raw)
		out = append(out, s)
	}
	return out
}
