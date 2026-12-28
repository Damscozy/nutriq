import type { FeedbackInput, FeedbackItem } from '@/types/api';

export interface FeedbackRepository {
  mine(signal?: AbortSignal): Promise<FeedbackItem[]>;
  /** Adds the platform and app version (no device identifiers). */
  submit(input: FeedbackInput): Promise<void>;
}
