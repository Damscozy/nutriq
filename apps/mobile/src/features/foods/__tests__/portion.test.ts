import type { FoodServing, NutrientValue, UnitConversion } from '@/types/api';
import { defaultSelection, gramsFor, macroSplit, roundNutrient, scaleNutrients } from '../domain/usecases/portion';

const serving = (over: Partial<FoodServing>): FoodServing => ({
  id: 's1',
  label: '1 cup',
  quantity: 1,
  unit: 'cup',
  grams: 158,
  is_default: false,
  description: null,
  volume_ml: null,
  basis: 'measured',
  verification_status: 'verified',
  source_id: 'src',
  source_reference: null,
  ...over,
});
const nv = (code: string, amount: number, over: Partial<NutrientValue> = {}): NutrientValue => ({
  code,
  name: code,
  unit: code === 'energy_kcal' ? 'kcal' : 'g',
  amount,
  per_quantity: 100,
  per_unit: 'g',
  basis: 'measured',
  verification_status: 'verified',
  source_id: 'src',
  source_reference: null,
  reviewed_at: null,
  ...over,
});
const conv: UnitConversion[] = [
  { unit: 'g', grams_per_unit: 1, basis: 'mass', note: '' },
  { unit: 'cup', grams_per_unit: 158, basis: 'serving', note: '' },
  { unit: 'tbsp', grams_per_unit: 9.88, basis: 'density', note: '' },
];
// USDA SR Legacy 20045, cooked white rice
const rice = [nv('energy_kcal', 130), nv('protein', 2.69), nv('carbohydrate', 28.17), nv('fat', 0.28)];

describe('portion arithmetic', () => {
  it('uses the default serving first', () => {
    const s = [serving({ id: 'a' }), serving({ id: 'b', is_default: true })];
    expect(defaultSelection(s)).toEqual({ kind: 'serving', servingId: 'b', count: 1 });
    expect(defaultSelection([])).toEqual({ kind: 'unit', unit: 'g', quantity: 100 });
  });

  it('converts servings and units with food-specific weights only', () => {
    const s = [serving({})];
    expect(gramsFor({ kind: 'serving', servingId: 's1', count: 1.5 }, s, conv)).toBe(237);
    expect(gramsFor({ kind: 'unit', unit: 'tbsp', quantity: 2 }, s, conv)).toBeCloseTo(19.76);
    // No piece conversion was offered for rice, so none is guessed.
    expect(gramsFor({ kind: 'unit', unit: 'piece', quantity: 1 }, s, conv)).toBeNull();
    expect(gramsFor({ kind: 'unit', unit: 'g', quantity: 0 }, s, conv)).toBeNull();
    expect(gramsFor({ kind: 'unit', unit: 'g', quantity: Number.NaN }, s, conv)).toBeNull();
  });

  it('scales and rounds like the backend engine', () => {
    const out = scaleNutrients(rice, 250, conv);
    const by = Object.fromEntries(out.map((n) => [n.code, n.amount]));
    expect(by).toEqual({ energy_kcal: 325, protein: 6.7, carbohydrate: 70.4, fat: 0.7 });
    expect(roundNutrient('energy_kcal', 308.1)).toBe(308);
    expect(roundNutrient('iron', 1.26)).toBe(1.3);
  });

  it('skips per-ml values when the food has no ml conversion', () => {
    expect(scaleNutrients([nv('energy_kcal', 63, { per_unit: 'ml' })], 100, conv)).toEqual([]);
    const withMl = [...conv, { unit: 'ml', grams_per_unit: 1.03, basis: 'density' as const, note: '' }];
    expect(scaleNutrients([nv('energy_kcal', 63, { per_unit: 'ml' })], 103, withMl)[0]?.amount).toBe(63);
  });

  it('flags estimates', () => {
    expect(scaleNutrients([nv('fat', 4, { basis: 'estimated', verification_status: 'estimated' })], 100, conv)[0]).toMatchObject({ estimated: true, verified: false });
  });

  it('splits energy across macros', () => {
    const split = macroSplit(scaleNutrients(rice, 100, conv));
    expect(split).not.toBeNull();
    expect((split?.protein ?? 0) + (split?.carbs ?? 0) + (split?.fat ?? 0)).toBeCloseTo(1);
    expect(macroSplit([])).toBeNull();
  });
});
