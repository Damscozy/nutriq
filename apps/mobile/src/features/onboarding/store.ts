import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { StorageKeys, zustandStorage } from '@/services/storage/async';
import { emptyDraft, type OnboardingDraft } from './model';

interface OnboardingStore {
  /** Owner of the draft; a different user signing in on the same device starts fresh. */
  userId: string | null;
  step: number;
  draft: OnboardingDraft;
  updatedAt: number;
  hydratedFromServer: boolean;
  init: (userId: string, firstName: string) => void;
  setStep: (step: number) => void;
  update: (patch: Partial<OnboardingDraft>) => void;
  replace: (step: number, draft: OnboardingDraft, updatedAt: number) => void;
  markHydrated: () => void;
  reset: () => void;
}

export const useOnboardingStore = create<OnboardingStore>()(
  persist(
    (set, get) => ({
      userId: null,
      step: 1,
      draft: emptyDraft(),
      updatedAt: 0,
      hydratedFromServer: false,
      init: (userId, firstName) => {
        if (get().userId !== userId) {
          set({ userId, step: 1, draft: emptyDraft(firstName), updatedAt: 0, hydratedFromServer: false });
        } else {
          set({ hydratedFromServer: false });
        }
      },
      setStep: (step) => set({ step, updatedAt: Date.now() }),
      update: (patch) => set((s) => ({ draft: { ...s.draft, ...patch }, updatedAt: Date.now() })),
      replace: (step, draft, updatedAt) => set({ step, draft, updatedAt }),
      markHydrated: () => set({ hydratedFromServer: true }),
      reset: () => set({ userId: null, step: 1, draft: emptyDraft(), updatedAt: 0, hydratedFromServer: false }),
    }),
    {
      name: StorageKeys.onboardingDraft,
      storage: zustandStorage,
      partialize: (s) => ({ userId: s.userId, step: s.step, draft: s.draft, updatedAt: s.updatedAt }),
    },
  ),
);
