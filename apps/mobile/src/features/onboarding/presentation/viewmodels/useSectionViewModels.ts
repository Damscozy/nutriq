/** What the section editors work out from an answer, and how each tap changes it. The answer itself lives with the screen. */
import { useState } from 'react';

import { NGN_BUDGET_RANGES, NIGERIAN_STATES } from '@/constants/profile-options';
import type {
  Allergy,
  HeightUnit,
  MealSlotConfig,
  ProfileAllergies,
  ProfileBudget,
  ProfileMealRoutine,
  ProfileMeasurements,
  ProfilePersonal,
  ProfileRestrictions,
  RestrictionCode,
  WeightUnit,
} from '@/types/api';
import { feetInchesToCm, kgToLb, lbToKg, round1 } from '@/utils/units';

import type { SectionEditorProps } from '../../domain/models/onboarding';
import { defaultSlots, normaliseRoutine } from '../../domain/usecases/steps';
import { splitDob } from '../../domain/validators/sections';

type Editor<T> = Pick<SectionEditorProps<T>, 'value' | 'onChange'>;

const MAX_MEALS = 8;

const replaceAt = <T>(list: T[], i: number, next: T): T[] => list.map((x, j) => (j === i ? next : x));
const removeAt = <T>(list: T[], i: number): T[] => list.filter((_, j) => j !== i);

export function usePersonalSectionViewModel({ value, onChange }: Editor<ProfilePersonal>) {
  const [stateQuery, setStateQuery] = useState('');
  const dob = splitDob(value.date_of_birth);
  const q = stateQuery.trim().toLowerCase();
  return {
    state: {
      dob,
      stateQuery,
      states: q ? NIGERIAN_STATES.filter((s) => s.name.toLowerCase().includes(q)) : NIGERIAN_STATES,
      stateName: NIGERIAN_STATES.find((s) => s.code === value.region)?.name,
    },
    actions: {
      setStateQuery,
      setDob: (patch: Partial<typeof dob>) => {
        const next = { ...dob, ...patch };
        const empty = !next.day && !next.month && !next.year;
        onChange({ date_of_birth: empty ? null : `${next.year}-${next.month}-${next.day}` });
      },
      // A region belongs to its country.
      setCountry: (code: string) => onChange({ country_code: code, region: code === value.country_code ? value.region : null }),
      toggleState: (code: string) => onChange({ region: value.region === code ? null : code }),
    },
  };
}

/** Answers are always kilograms and centimetres; the dials show the person's own units. */
export function useMeasurementsSectionViewModel({ value, onChange, units }: Editor<ProfileMeasurements> & { units: { weight: WeightUnit; height: HeightUnit } }) {
  const lb = units.weight === 'lb';
  const toUnit = (kg: number) => (lb ? kgToLb(kg) : kg);
  const shown = (kg: number | null) => (kg == null ? null : toUnit(kg));
  const toKg = (n: number | null) => (n != null && lb ? lbToKg(n) : n);
  const { height_cm, weight_kg, target_weight_kg } = value;
  const diff = target_weight_kg != null && weight_kg != null ? round1(toUnit(weight_kg) - toUnit(target_weight_kg)) : 0;
  return {
    state: {
      // The rulers cover what the server accepts: 20 to 400 kg and 50 to 272 cm.
      weightRuler: lb ? { unit: 'lb', min: 45, max: 881, step: 1 } : { unit: 'kg', min: 20, max: 400, step: 0.5 },
      heightInches: height_cm == null ? null : Math.round(height_cm / 2.54),
      weight: shown(weight_kg),
      weightStart: toUnit(70),
      target: shown(target_weight_kg),
      targetStart: toUnit(weight_kg ?? 70),
      targetHint: diff ? `That’s ${Math.abs(diff)} ${units.weight} to ${diff > 0 ? 'lose' : 'gain'}. A steady pace is about ${lb ? '0.5–1 lb' : '0.25–0.5 kg'} a week.` : undefined,
    },
    actions: {
      setInches: (n: number | null) => onChange({ height_cm: n == null ? null : feetInchesToCm(0, n) }),
      setWeight: (n: number | null) => onChange({ weight_kg: toKg(n) }),
      setTarget: (n: number | null) => onChange({ target_weight_kg: toKg(n) }),
    },
  };
}

export function useRestrictionsSectionViewModel({ value, onChange }: Editor<ProfileRestrictions>) {
  const list = value.dietary_restrictions;
  const selected = new Set(list.map((r) => r.restriction));
  const other = list.find((r) => r.restriction === 'other');
  return {
    state: { selected, other, unchecked: selected.has('low_sodium') || !!other },
    actions: {
      toggle: (code: RestrictionCode) =>
        onChange({ dietary_restrictions: selected.has(code) ? list.filter((r) => r.restriction !== code) : [...list, { restriction: code, details: null }] }),
      describeOther: (details: string) => onChange({ dietary_restrictions: list.map((r) => (r.restriction === 'other' ? { ...r, details } : r)) }),
    },
  };
}

export function useAllergiesSectionViewModel({ value, onChange }: Editor<ProfileAllergies>) {
  const list = value.allergies;
  const listed = new Set(list.filter((a) => a.allergen !== 'custom').map((a) => a.allergen));
  const set = (allergies: Allergy[]) => onChange({ allergies });
  return {
    state: { hasAllergies: value.allergy_status === 'has_allergies', listed },
    actions: {
      answerYes: () => onChange({ allergy_status: 'has_allergies' }),
      answerNone: () => onChange({ allergy_status: 'none_known', allergies: [] }),
      toggle: (code: Allergy['allergen']) =>
        set(listed.has(code) ? list.filter((a) => a.allergen !== code) : [...list, { allergen: code, custom_name: null, severity: 'unknown', notes: null }]),
      addCustom: () => set([...list, { allergen: 'custom', custom_name: '', severity: 'unknown', notes: null }]),
      update: (i: number, next: Allergy) => set(replaceAt(list, i, next)),
      remove: (i: number) => set(removeAt(list, i)),
    },
  };
}

export function useMealRoutineSectionViewModel({ value, onChange }: Editor<ProfileMealRoutine>) {
  const slots = value.meal_slots;
  const setSlots = (meal_slots: MealSlotConfig[]) => onChange(normaliseRoutine({ ...value, meal_slots }));
  return {
    state: { canAdd: slots.length < MAX_MEALS },
    actions: {
      setFrequency: (n: 2 | 3 | 4 | 5) => onChange({ meal_frequency: n, meal_slots: defaultSlots(n) }),
      setCustomFrequency: () => onChange({ meal_frequency: null }),
      updateSlot: (i: number, next: MealSlotConfig) => setSlots(replaceAt(slots, i, next)),
      removeSlot: (i: number) => setSlots(removeAt(slots, i)),
      addSlot: () => onChange({ meal_frequency: null, meal_slots: [...slots, { slot: 'custom', label: 'Custom meal', time: '17:00', enabled: true }] }),
      setPreference: (patch: Partial<ProfileMealRoutine['meal_preferences']>) => onChange({ meal_preferences: { ...value.meal_preferences, ...patch } }),
    },
  };
}

type Range = { min: number; max: number };

export function useBudgetSectionViewModel({ value, onChange }: Editor<ProfileBudget>) {
  const enabled = value.budget_period != null;
  const period = value.budget_period ?? 'weekly';
  const ranges = value.currency === 'NGN' ? NGN_BUDGET_RANGES[period] : [];
  const isChosen = (r: Range) => value.budget_min_amount === r.min && value.budget_amount === r.max;
  const custom = enabled && !ranges.some(isChosen);
  const noAmount = { budget_amount: null, budget_min_amount: null };
  return {
    state: { enabled, period, per: period === 'daily' ? 'day' : period === 'weekly' ? 'week' : 'month', ranges, isChosen, custom, customAmount: custom ? value.budget_amount : null },
    actions: {
      setEnabled: (on: boolean) => onChange(on ? { budget_period: 'weekly' } : { budget_period: null, ...noAmount }),
      setPeriod: (budget_period: ProfileBudget['budget_period']) => budget_period && onChange({ budget_period, ...noAmount }),
      setCurrency: (currency: string) => onChange({ currency, ...noAmount }),
      setRange: (r: Range) => onChange({ budget_min_amount: r.min, budget_amount: r.max }),
      setAmount: (n: number | null) => onChange({ budget_amount: n, budget_min_amount: null }),
    },
  };
}
