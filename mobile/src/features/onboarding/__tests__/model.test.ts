import { buildSubmission, composeDob, emptyDraft, firstInvalidStep, hydrateDraft, validateStep, type OnboardingDraft } from '../model';

const now = new Date('2026-12-11T10:00:00Z');

function complete(): OnboardingDraft {
  return {
    ...emptyDraft('Tunde'),
    dob_day: '20',
    dob_month: '5',
    dob_year: '1995',
    gender: 'male',
    height_cm: 178,
    weight_kg: 64,
    goal: 'gain_weight',
    diet_type: 'omnivore',
    activity_level: 'light',
    favourite_foods: [{ id: 'f1', name: 'Jollof rice' }],
    excluded_ingredients: ['beans'],
    budget_enabled: true,
    budget_amount: 4000,
  };
}

describe('onboarding model', () => {
  it('composes only real calendar dates', () => {
    expect(composeDob('20', '5', '1995')).toBe('1995-05-20');
    expect(composeDob('31', '2', '2000')).toBeNull();
    expect(composeDob('1', '1', '95')).toBeNull();
  });

  it('validates the personal step including age limits', () => {
    const d = { ...complete(), dob_year: '2020' };
    expect(validateStep(2, d, now).dob).toMatch(/13/);
    expect(validateStep(2, { ...complete(), height_cm: null }, now).height_cm).toBeDefined();
    expect(validateStep(2, complete(), now)).toEqual({});
  });

  it('requires a description for an "other" diet', () => {
    expect(validateStep(4, { ...complete(), diet_type: 'other', diet_type_other: ' ' }).diet_type_other).toBeDefined();
  });

  it('rejects a food that is both favourite and disliked', () => {
    const d = { ...complete(), disliked_foods: [{ id: 'f1', name: 'Jollof rice' }] };
    expect(validateStep(5, d).disliked_foods).toBeDefined();
  });

  it('requires at least one enabled meal and valid times', () => {
    const none = { ...complete(), meal_slots: complete().meal_slots.map((s) => ({ ...s, enabled: false })) };
    expect(Object.keys(validateStep(6, none))).not.toHaveLength(0);
    const badTime = { ...complete(), wake_time: '25:00' };
    expect(validateStep(6, badTime).wake_time).toBeDefined();
  });

  it('requires explicit consent before finishing', () => {
    expect(validateStep(9, complete()).ai_consent).toBeDefined();
    expect(validateStep(9, { ...complete(), ai_consent: true })).toEqual({});
  });

  it('finds the first invalid step for the summary', () => {
    expect(firstInvalidStep(complete())).toBeNull();
    expect(firstInvalidStep({ ...complete(), goal: null })).toBe(3);
  });

  it('builds a metric submission that matches the contract', () => {
    const s = buildSubmission({ ...complete(), meal_frequency: 'custom', budget_enabled: false }, 'Africa/Lagos');
    expect(s.profile.date_of_birth).toBe('1995-05-20');
    expect(s.profile.meal_frequency).toBeNull();
    expect(s.profile.budget_amount).toBeNull();
    expect(s.profile.budget_period).toBeNull();
    expect(s.profile.timezone).toBe('Africa/Lagos');
    expect(s.preferences.favourite_food_ids).toEqual(['f1']);
    expect(s.profile.diet_type_other).toBeNull();
  });

  it('hydrates drafts defensively', () => {
    expect(hydrateDraft(null, 'A').first_name).toBe('A');
    expect(hydrateDraft({ goal: 'lose_weight', meal_slots: [] }, 'A').meal_slots.length).toBe(5);
  });
});
