import type { FoodDetail, FoodServing, FoodType, NutrientValue, UnitConversion } from '@/types/api';

/**
 * Portion arithmetic for the food detail screen. It mirrors the backend engine (services/api/internal/nutrition)
 * for a single food so the numbers update as the user types, using only values and conversions the API returned:
 * nothing here invents a weight for a cup or a piece. Multi-food totals always come from POST /nutrition/calculate.
 */
export type PortionSelection =
  | { kind: 'serving'; servingId: string; count: number }
  | { kind: 'unit'; unit: string; quantity: number };

export const UNIT_LABELS: Record<string, string> = {
  g: 'g',
  kg: 'kg',
  oz: 'oz',
  lb: 'lb',
  ml: 'ml',
  l: 'L',
  cup: 'cup',
  tbsp: 'tbsp',
  tsp: 'tsp',
  fl_oz: 'fl oz',
};

export function defaultSelection(servings: FoodServing[]): PortionSelection {
  const def = servings.find((s) => s.is_default) ?? servings[0];
  return def ? { kind: 'serving', servingId: def.id, count: 1 } : { kind: 'unit', unit: 'g', quantity: 100 };
}

/** Grams for a selection, or null when the selection cannot be converted (unknown serving/unit, bad quantity). */
export function gramsFor(sel: PortionSelection, servings: FoodServing[], conversions: UnitConversion[]): number | null {
  if (sel.kind === 'serving') {
    const s = servings.find((x) => x.id === sel.servingId);
    if (!s || !(sel.count > 0) || !Number.isFinite(sel.count)) return null;
    return sel.count * s.grams;
  }
  const c = conversions.find((x) => x.unit === sel.unit);
  if (!c || !(sel.quantity > 0) || !Number.isFinite(sel.quantity)) return null;
  return sel.quantity * c.grams_per_unit;
}

/** Backend rounding: energy to whole kcal, everything else to 0.1. */
export function roundNutrient(code: string, v: number): number {
  return code === 'energy_kcal' ? Math.round(v) : Math.round(v * 10) / 10;
}

export interface ScaledNutrient {
  code: string;
  name: string;
  unit: string;
  amount: number;
  estimated: boolean;
  verified: boolean;
}

/** Scales per-reference values to `grams`. Values stored per ml need the food's ml conversion; without it they are skipped. */
export function scaleNutrients(nutrients: NutrientValue[], grams: number, conversions: UnitConversion[]): ScaledNutrient[] {
  const gPerMl = conversions.find((c) => c.unit === 'ml')?.grams_per_unit;
  const out: ScaledNutrient[] = [];
  for (const n of nutrients) {
    let ref = n.per_quantity > 0 ? n.per_quantity : 100;
    if (n.per_unit === 'ml') {
      if (!gPerMl) continue;
      ref *= gPerMl;
    }
    out.push({
      code: n.code,
      name: n.name,
      unit: n.unit,
      amount: roundNutrient(n.code, (n.amount * grams) / ref),
      estimated: n.basis === 'estimated',
      verified: n.verification_status === 'verified',
    });
  }
  return out;
}

export function formatAmount(n: { amount: number; unit: string }): string {
  if (n.unit === 'kcal') return `${n.amount} kcal`;
  return `${n.amount} ${n.unit}`;
}

/** Share of energy from protein, carbs and fat (4/4/9 kcal per g), for the macro bar. Null without all three. */
export function macroSplit(nutrients: ScaledNutrient[]): { protein: number; carbs: number; fat: number } | null {
  const get = (c: string) => nutrients.find((n) => n.code === c)?.amount;
  const p = get('protein');
  const c = get('carbohydrate');
  const f = get('fat');
  if (p === undefined || c === undefined || f === undefined) return null;
  const total = p * 4 + c * 4 + f * 9;
  if (total <= 0) return null;
  return { protein: (p * 4) / total, carbs: (c * 4) / total, fat: (f * 9) / total };
}

/** Maps the user's allergy codes onto catalogue allergen codes. */
export function catalogueAllergen(code: string): string {
  return code === 'wheat' ? 'wheat_gluten' : code;
}

export function allergenLabel(code: string): string {
  const labels: Record<string, string> = {
    peanut: 'Peanut (groundnut)',
    tree_nut: 'Tree nuts',
    milk: 'Milk',
    egg: 'Egg',
    fish: 'Fish',
    shellfish: 'Shellfish (e.g. crayfish, prawns)',
    soy: 'Soy',
    wheat_gluten: 'Wheat / gluten',
    sesame: 'Sesame',
  };
  return labels[code] ?? code.replace(/_/g, ' ');
}

export function verificationLabel(v: Pick<FoodDetail['verification'], 'status' | 'basis'>): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  switch (v.status) {
    case 'incomplete':
      return { label: 'Nutrition data incomplete', tone: 'neutral' };
    case 'rejected':
      return { label: 'Values rejected in review', tone: 'neutral' };
    case 'estimated':
      return { label: 'Estimated', tone: 'warning' };
    case 'verified':
      return { label: 'Verified source', tone: 'success' };
    default:
      return { label: 'Unverified', tone: 'warning' };
  }
}

export const FOOD_TYPE_LABELS: Record<FoodType, string> = {
  ingredient: 'Ingredient',
  prepared_food: 'Dish',
  recipe: 'Recipe',
  beverage: 'Drink',
};

/** The number in the amount box: servings, or a quantity of the chosen unit. */
export const amountOf = (sel: PortionSelection): number => (sel.kind === 'serving' ? sel.count : sel.quantity);

export const withAmount = (sel: PortionSelection, n: number): PortionSelection => (sel.kind === 'serving' ? { ...sel, count: n } : { ...sel, quantity: n });

const isMetric = (unit: string) => unit === 'g' || unit === 'ml';
const round2 = (n: number) => Math.round(n * 100) / 100;

/** How far one tap on + or − moves the amount; it never goes below one step. */
export const amountStep = (sel: PortionSelection): number => (sel.kind === 'unit' && isMetric(sel.unit) ? 10 : 0.5);

export function nudgeAmount(sel: PortionSelection, direction: 1 | -1): PortionSelection {
  const step = amountStep(sel);
  const amount = Math.max(amountOf(sel) || 0, 0);
  return withAmount(sel, Math.max(step, round2(amount + direction * step)));
}

export const pickServing = (sel: PortionSelection, servingId: string): PortionSelection => ({ kind: 'serving', servingId, count: sel.kind === 'serving' ? sel.count : 1 });

export const pickUnit = (unit: UnitConversion['unit']): PortionSelection => ({ kind: 'unit', unit, quantity: isMetric(unit) ? 100 : 1 });

/** Units worth offering: those measured for this food, plus kitchen measures taken from a serving. */
export const offeredUnits = (conversions: UnitConversion[]): UnitConversion[] =>
  conversions.filter((c) => c.basis !== 'serving' || ['cup', 'tbsp', 'tsp', 'fl_oz'].includes(c.unit));
