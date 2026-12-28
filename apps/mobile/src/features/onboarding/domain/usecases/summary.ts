/** Plain-language summaries of each section, for the review step and the profile overview. */
import {
  ACTIVITY_LEVELS,
  ALLERGENS,
  ALLERGY_SEVERITIES,
  BIOLOGICAL_SEXES,
  COUNTRIES,
  DIETARY_RESTRICTIONS,
  FOOD_CATEGORIES,
  GOALS,
  labelFor,
  MEAL_SIZES,
  SECONDARY_GOALS,
  SNACK_PREFERENCES,
  stateName,
  WORK_ROUTINES,
} from '@/constants/profile-options';
import { clock12, formatMoney } from '@/utils/format';
import { formatHeight, formatWeight } from '@/utils/units';
import type { OnboardingAnswers } from '../models/onboarding';

export interface SummaryRow {
  label: string;
  value: string;
}

const list = (xs: string[], empty = 'None') => (xs.length ? xs.join(', ') : empty);

export function formatDob(iso: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Not set';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function summarise(a: OnboardingAnswers): Record<'personal' | 'measurements' | 'goals' | 'activity' | 'preferences' | 'restrictions' | 'routine' | 'budget', SummaryRow[]> {
  const p = a.personal;
  const country = COUNTRIES.find((c) => c.code === p.country_code)?.name ?? p.country_code;
  const region = p.country_code === 'NG' ? stateName(p.region) : p.region;
  const m = a.measurements;
  const r = a.mealRoutine;
  const b = a.budget;
  const per = b.budget_period === 'daily' ? 'day' : b.budget_period === 'weekly' ? 'week' : 'month';
  const budget =
    b.budget_period && b.budget_amount
      ? `${b.budget_min_amount != null ? `${formatMoney(b.budget_min_amount, b.currency)} – ` : ''}${formatMoney(b.budget_amount, b.currency)} per ${per} (estimate)`
      : 'No budget set';
  const allergies =
    a.allergies.allergy_status === 'unknown'
      ? 'Not answered yet'
      : a.allergies.allergy_status === 'none_known'
        ? 'No known food allergies'
        : list(
            a.allergies.allergies.map((x) => {
              const name = x.allergen === 'custom' ? (x.custom_name ?? 'Other') : labelFor(ALLERGENS, x.allergen);
              return x.severity === 'unknown' ? name : `${name} (${labelFor(ALLERGY_SEVERITIES, x.severity).toLowerCase()})`;
            }),
          );
  const sizes = (['breakfast', 'lunch', 'dinner'] as const)
    .filter((k) => r.meal_preferences[k])
    .map((k) => `${k[0]!.toUpperCase()}${k.slice(1)}: ${labelFor(MEAL_SIZES, r.meal_preferences[k]).toLowerCase()}`);
  if (r.meal_preferences.snacks) sizes.push(`Snacks: ${labelFor(SNACK_PREFERENCES, r.meal_preferences.snacks).toLowerCase()}`);

  return {
    personal: [
      { label: 'Name', value: p.full_name || 'Not set' },
      { label: 'Date of birth', value: formatDob(p.date_of_birth) },
      { label: 'Biological sex', value: p.biological_sex ? labelFor(BIOLOGICAL_SEXES, p.biological_sex) : 'Not set' },
      { label: 'Location', value: region ? `${region}, ${country}` : country },
      { label: 'Units', value: `${p.weight_unit}, ${p.height_unit === 'ft_in' ? 'ft/in' : 'cm'}` },
    ],
    measurements: [
      { label: 'Height', value: m.height_cm == null ? 'Not set' : formatHeight(m.height_cm, p.height_unit) },
      { label: 'Weight', value: m.weight_kg == null ? 'Not set' : formatWeight(m.weight_kg, p.weight_unit) },
      { label: 'Target weight', value: m.target_weight_kg == null ? 'Not set' : formatWeight(m.target_weight_kg, p.weight_unit) },
    ],
    goals: [
      { label: 'Main goal', value: a.goals.goal ? labelFor(GOALS, a.goals.goal) : 'Not chosen' },
      { label: 'Also', value: list(a.goals.secondary_goals.map((g) => labelFor(SECONDARY_GOALS, g))) },
      ...(a.goals.goal_description?.trim() ? [{ label: 'In your words', value: a.goals.goal_description.trim() }] : []),
    ],
    activity: [
      { label: 'Activity', value: a.activity.activity_level ? labelFor(ACTIVITY_LEVELS, a.activity.activity_level) : 'Not chosen' },
      ...(a.activity.exercise_days_per_week != null ? [{ label: 'Exercise days', value: `${a.activity.exercise_days_per_week} a week` }] : []),
      ...(a.activity.work_routine ? [{ label: 'Work', value: labelFor(WORK_ROUTINES, a.activity.work_routine) }] : []),
    ],
    preferences: [
      { label: 'Enjoys', value: list(a.preferences.food_categories.map((c) => labelFor(FOOD_CATEGORIES, c)), 'No preference') },
      ...(a.preferences.food_preference_notes?.trim() ? [{ label: 'Notes', value: a.preferences.food_preference_notes.trim() }] : []),
    ],
    restrictions: [
      {
        label: 'Restrictions',
        value: list(a.restrictions.dietary_restrictions.map((x) => (x.restriction === 'other' && x.details ? x.details : labelFor(DIETARY_RESTRICTIONS, x.restriction)))),
      },
      { label: 'Allergies', value: allergies },
    ],
    routine: [
      { label: 'Meals', value: list(r.meal_slots.filter((s) => s.enabled).map((s) => `${s.label} ${clock12(s.time)}`)) },
      ...(sizes.length ? [{ label: 'Sizes', value: sizes.join(' · ') }] : []),
      { label: 'Day', value: r.wake_time || r.sleep_time ? `Up ${r.wake_time ? clock12(r.wake_time) : '—'}, bed ${r.sleep_time ? clock12(r.sleep_time) : '—'}` : 'Not set' },
      { label: 'Time zone', value: r.timezone },
    ],
    budget: [{ label: 'Budget', value: budget }],
  };
}
