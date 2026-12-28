import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { StorageKeys, zustandStorage } from '@/services/storage/async';
import { onSignOut } from '@/features/auth/presentation/state/session-store';
import type { AnswerKey, OnboardingAnswers } from '../../domain/models/onboarding';

/**
 * Onboarding workflow state. Answers are kept on the device as the user types, so nothing is lost if the app closes
 * or a save fails. Steps whose last save did not reach the server are listed in `unsynced` and retried when online.
 * Cleared on sign-out and after onboarding completes.
 */
interface OnboardingStore {
  /** Owner of the answers; a different user on the same device starts fresh. */
  userId: string | null;
  step: number;
  answers: OnboardingAnswers | null;
  completedSteps: number[];
  unsynced: number[];
  /** Step → server message when a background sync was rejected; the user must fix that step. */
  rejected: Record<number, string>;
  /** Set after "Complete My Profile" so Home can greet the user once. */
  welcomePending: boolean;
  /** User whose answers were reconciled with the server in this app session (not persisted). */
  bootstrappedFor: string | null;
  markBootstrapped: (userId: string) => void;
  start: (s: { userId: string; step: number; answers: OnboardingAnswers; completedSteps: number[] }) => void;
  setStep: (step: number) => void;
  update: <K extends AnswerKey>(key: K, patch: Partial<OnboardingAnswers[K]>) => void;
  markSaved: (step: number) => void;
  markUnsynced: (step: number) => void;
  markRejected: (step: number, message: string) => void;
  finish: () => void;
  dismissWelcome: () => void;
  reset: () => void;
}

const initial = { userId: null, step: 1, answers: null, completedSteps: [], unsynced: [], rejected: {}, welcomePending: false, bootstrappedFor: null };

const addUnique = (xs: number[], x: number) => (xs.includes(x) ? xs : [...xs, x].sort((a, b) => a - b));

export const useOnboardingStore = create<OnboardingStore>()(
  persist(
    (set) => ({
      ...initial,
      start: ({ userId, step, answers, completedSteps }) => set({ userId, step, answers, completedSteps, unsynced: [], rejected: {} }),
      setStep: (step) => set({ step }),
      update: (key, patch) =>
        set((s) => (s.answers ? { answers: { ...s.answers, [key]: { ...s.answers[key], ...patch } } } : {})),
      markSaved: (step) =>
        set((s) => {
          const rejected = { ...s.rejected };
          delete rejected[step];
          return { completedSteps: addUnique(s.completedSteps, step), unsynced: s.unsynced.filter((x) => x !== step), rejected };
        }),
      markUnsynced: (step) => set((s) => ({ completedSteps: addUnique(s.completedSteps, step), unsynced: addUnique(s.unsynced, step) })),
      markRejected: (step, message) =>
        set((s) => ({ unsynced: s.unsynced.filter((x) => x !== step), completedSteps: s.completedSteps.filter((x) => x !== step), rejected: { ...s.rejected, [step]: message } })),
      finish: () => set({ ...initial, welcomePending: true }),
      dismissWelcome: () => set({ welcomePending: false }),
      markBootstrapped: (bootstrappedFor) => set({ bootstrappedFor }),
      reset: () => set(initial),
    }),
    {
      name: StorageKeys.onboardingDraft,
      version: 2,
      storage: zustandStorage,
      // v1 drafts used a different shape; drop them rather than guess.
      migrate: () => initial as unknown as OnboardingStore,
      partialize: (s) => ({
        userId: s.userId,
        step: s.step,
        answers: s.answers,
        completedSteps: s.completedSteps,
        unsynced: s.unsynced,
        rejected: s.rejected,
        welcomePending: s.welcomePending,
      }),
    },
  ),
);

onSignOut(() => useOnboardingStore.getState().reset());
