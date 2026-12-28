import type { FeedbackArea, FeedbackKind, FoodCorrectionField } from '@/types/api';

import type { FeedbackRepository } from '../repositories/FeedbackRepository';

const MIN_MESSAGE = 3;

export interface FeedbackDraft {
  kind: Exclude<FeedbackKind, 'food_correction'>;
  area: FeedbackArea;
  rating: number | null;
  message: string;
}

export interface CorrectionDraft {
  field: FoodCorrectionField | null;
  suggested: string;
  source: string;
  message: string;
}

/** A rating needs only its stars. Everything else needs a few words. */
export const canSendFeedback = (d: FeedbackDraft): boolean => (d.kind === 'rating' ? d.rating !== null : d.message.trim().length >= MIN_MESSAGE);

export const canSendCorrection = (d: CorrectionDraft): boolean => d.field !== null && (d.suggested.trim().length > 0 || d.message.trim().length >= MIN_MESSAGE);

export function createFeedbackUseCases(repo: FeedbackRepository) {
  return {
    mine: (signal?: AbortSignal) => repo.mine(signal),
    send: ({ kind, area, rating, message }: FeedbackDraft) =>
      repo.submit({ kind, area, message: message.trim(), ...(kind === 'rating' && rating !== null ? { rating } : {}) }),
    /** Goes to the nutrition data team. It never changes the food by itself. */
    async reportFood(foodId: string, d: CorrectionDraft): Promise<void> {
      if (!d.field) return;
      const source = d.source.trim();
      await repo.submit({
        kind: 'food_correction',
        food_id: foodId,
        message: d.message.trim(),
        correction: { field: d.field, suggested_value: d.suggested.trim(), ...(source ? { source } : {}) },
        screen: 'food_detail',
      });
    },
  };
}
