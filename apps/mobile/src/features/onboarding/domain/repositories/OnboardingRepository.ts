import type { OnboardingCompleteResponse, OnboardingState, OnboardingStepBodies } from '@/types/api';

export type OnboardingStepBody = OnboardingStepBodies[keyof OnboardingStepBodies];

export interface OnboardingRepository {
  load(signal?: AbortSignal): Promise<OnboardingState>;
  /** An empty body records the step as skipped. */
  saveStep(step: number, body: OnboardingStepBody | Record<string, never>): Promise<void>;
  complete(): Promise<OnboardingCompleteResponse>;
}
