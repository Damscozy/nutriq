import type { FoodSuggestion, FoodSuggestions, InferredPreference, MealSlotName, RecommendationFeedbackInput, RecommendationSignal } from '@/types/api';

import type { PreferenceAnswer, RecommendationRepository } from '../repositories/RecommendationRepository';

/** Every reaction, and what it does to later suggestions. */
export const SIGNALS: { signal: RecommendationSignal; label: string; done: string }[] = [
  { signal: 'like', label: 'Like', done: 'Got it, we will suggest more like this.' },
  { signal: 'dislike', label: 'Not for me', done: 'We will stop suggesting this.' },
  { signal: 'not_interested', label: 'Not now', done: 'Hidden for 30 days.' },
  { signal: 'too_expensive', label: 'Too expensive', done: 'We will suggest it less often.' },
  { signal: 'too_difficult', label: 'Too hard to make', done: 'We will suggest it less often.' },
  { signal: 'unavailable_locally', label: 'Not available here', done: 'Hidden for 90 days.' },
  { signal: 'eaten_recently', label: 'Had it recently', done: 'We will suggest it less for two weeks.' },
];

/** Why a food was picked first, then what counts against it. */
export function reasonsOf(item: FoodSuggestion): { code: string; text: string; against: boolean }[] {
  const pick = (against: boolean) => item.reasons.filter((r) => (against ? r.weight < 0 : r.weight > 0)).map((r) => ({ code: r.code, text: r.text, against }));
  return [...pick(false), ...pick(true)];
}

export function emptyReason({ filtered }: Pick<FoodSuggestions, 'filtered'>): string {
  return filtered.safety > 0
    ? `We left out ${filtered.safety} foods because they may not be safe for your allergies or diet, or their allergen data is incomplete. We would rather suggest nothing than guess.`
    : 'Try another meal, or clear some of your feedback in personalisation settings.';
}

const STATUS_TEXT: Record<InferredPreference['status'], string> = {
  inferred: 'Guessed from your feedback',
  confirmed: 'You confirmed this',
  rejected: 'You said this is wrong, so we ignore it',
};

export function describePreference(p: InferredPreference): { title: string; detail: string } {
  return {
    title: `You ${p.direction === 'likes' ? 'seem to like' : 'seem to avoid'} ${p.label}`,
    detail: `${STATUS_TEXT[p.status]} · based on ${p.evidence_count} ${p.evidence_count === 1 ? 'reaction' : 'reactions'}`,
  };
}

export function createRecommendationUseCases(repo: RecommendationRepository) {
  return {
    foods: (slot: MealSlotName, signal?: AbortSignal) => repo.foods(slot, signal),
    react: (input: RecommendationFeedbackInput) => repo.react(input),
    learned: (signal?: AbortSignal) => repo.learned(signal),
    answer: (answer: PreferenceAnswer) => repo.answer(answer),
    reset: () => repo.reset(),
  };
}
