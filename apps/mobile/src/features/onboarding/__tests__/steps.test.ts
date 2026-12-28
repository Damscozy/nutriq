import type { Profile } from '@/types/api';
import {
  answersFromProfile,
  defaultSlots,
  emptyAnswers,
  firstIncompleteStep,
  normaliseRoutine,
  normaliseServerErrors,
  stepBody,
  validateStep,
} from '../domain/usecases/steps';
import { composeDob, splitDob } from '../domain/validators/sections';

const base = () => emptyAnswers('Ada Obi', 'Africa/Lagos');

describe('onboarding steps', () => {
  it('composes only real calendar dates and round-trips partial input', () => {
    expect(composeDob('29', '2', '2024')).toBe('2024-02-29');
    expect(composeDob('29', '2', '2023')).toBeNull();
    expect(splitDob('1995-3-')).toEqual({ year: '1995', month: '3', day: '' });
  });

  it('validates personal details including the minimum age', () => {
    const a = base();
    a.personal.full_name = ' ';
    a.personal.date_of_birth = '2024-01-01';
    const e = validateStep(1, a);
    expect(e.full_name).toBeDefined();
    expect(e.date_of_birth).toMatch(/at least 13/);
    a.personal.full_name = 'Ada Obi';
    a.personal.date_of_birth = '1995-03-14';
    a.personal.region = 'XX';
    expect(validateStep(1, a)).toEqual({ region: expect.any(String) });
    a.personal.region = 'FC';
    expect(validateStep(1, a)).toEqual({});
  });

  it('checks measurements in canonical units', () => {
    const a = base();
    a.measurements.height_cm = 300;
    expect(validateStep(2, a).height_cm).toBeDefined();
  });

  it('requires an explicit allergy answer: an empty list is not "no allergies"', () => {
    const a = base();
    expect(validateStep(6, a).allergy_status).toBeDefined();
    a.allergies.allergy_status = 'has_allergies';
    expect(validateStep(6, a).allergies).toBeDefined();
    a.allergies.allergies = [{ allergen: 'peanut', custom_name: null, severity: 'severe', notes: null }];
    expect(validateStep(6, a)).toEqual({});
  });

  it('keeps restrictions and allergies separate in the step 6 body', () => {
    const a = base();
    a.restrictions.dietary_restrictions = [{ restriction: 'other', details: '  no pork  ' }, { restriction: 'halal', details: 'ignored' }];
    a.allergies = { allergy_status: 'none_known', allergies: [{ allergen: 'egg', custom_name: null, severity: 'mild', notes: null }] };
    expect(stepBody(6, a)).toEqual({
      dietary_restrictions: [
        { restriction: 'other', details: 'no pork' },
        { restriction: 'halal', details: null },
      ],
      allergy_status: 'none_known',
      allergies: [],
    });
  });

  it('builds default meal times for 2 to 5 meals', () => {
    expect(defaultSlots(2).filter((s) => s.enabled).map((s) => s.slot)).toEqual(['breakfast', 'dinner']);
    expect(defaultSlots(5).every((s) => s.enabled)).toBe(true);
  });

  it('switches to a custom schedule when meals no longer match the chosen count', () => {
    const r = base().mealRoutine;
    expect(normaliseRoutine(r).meal_frequency).toBe(3);
    const fewer = { ...r, meal_slots: r.meal_slots.map((s) => (s.slot === 'lunch' ? { ...s, enabled: false } : s)) };
    expect(normaliseRoutine(fewer).meal_frequency).toBeNull();
  });

  it('rejects invalid meal times', () => {
    const a = base();
    a.mealRoutine.meal_slots[0]!.time = '25:00';
    expect(validateStep(7, a).meal_slots).toBeDefined();
  });

  it('requires a positive budget amount once a period is set', () => {
    const a = base();
    a.budget.budget_period = 'weekly';
    expect(validateStep(8, a).budget_amount).toBeDefined();
    a.budget.budget_amount = 20000;
    a.budget.budget_min_amount = 10000;
    expect(validateStep(8, a)).toEqual({});
  });

  it('strips section prefixes from server errors', () => {
    expect(normaliseServerErrors({ 'allergies.allergy_status': 'is required' })).toEqual({ allergy_status: 'Is required' });
  });

  it('finds the first step still missing required answers', () => {
    const a = base();
    expect(firstIncompleteStep(a)).toBe(3);
    a.goals.goal = 'maintain_weight';
    a.activity.activity_level = 'light';
    expect(firstIncompleteStep(a)).toBe(6);
    a.allergies.allergy_status = 'none_known';
    expect(firstIncompleteStep(a)).toBeNull();
  });

  it('prefills from the server profile but takes the device time zone', () => {
    const profile = { ...base().personal, ...base().measurements, ...base().goals, ...base().activity, ...base().preferences, ...base().restrictions, ...base().allergies, ...base().budget, meal_frequency: 4, meal_slots: defaultSlots(4), meal_preferences: { snacks: 'one' }, wake_time: '06:00', sleep_time: null, timezone: 'UTC', theme: 'system', hydration_target_ml: null, first_name: 'Ada', onboarding_completed_at: null, updated_at: '' } as Profile;
    const a = answersFromProfile(profile, 'Africa/Lagos');
    expect(a.mealRoutine).toMatchObject({ meal_frequency: 4, timezone: 'Africa/Lagos', meal_preferences: { snacks: 'one' } });
  });
});
