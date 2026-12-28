import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { zustandStorage } from '@/services/storage/async';
import type { PaywallTrigger } from '../../domain/models/subscription';

/**
 * Client-only subscription UI state. Access itself is never stored here: it always comes from the server
 * (TanStack Query), so a stale device can't unlock anything.
 */
export type PurchasePhase = 'idle' | 'purchasing' | 'verifying' | 'awaiting_verification' | 'store_pending';

interface SubscriptionUIState {
  phase: PurchasePhase;
  /** The plan a completed purchase is waiting on the server to confirm. */
  pendingPlanCode: string | null;
  pendingSince: number | null;
  /** When each automatic upgrade prompt was last shown (ms). Persisted so prompts don't nag. */
  promptShownAt: Partial<Record<PaywallTrigger, number>>;
  setPhase: (phase: PurchasePhase, planCode?: string | null) => void;
  clearPending: () => void;
  markPromptShown: (trigger: PaywallTrigger, at?: number) => void;
  reset: () => void;
}

export const PROMPT_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

export const useSubscriptionStore = create<SubscriptionUIState>()(
  persist(
    (set) => ({
      phase: 'idle',
      pendingPlanCode: null,
      pendingSince: null,
      promptShownAt: {},
      setPhase: (phase, planCode) =>
        set((s) => ({
          phase,
          pendingPlanCode: planCode === undefined ? s.pendingPlanCode : planCode,
          pendingSince: phase === 'awaiting_verification' || phase === 'store_pending' ? (s.pendingSince ?? Date.now()) : s.pendingSince,
        })),
      clearPending: () => set({ phase: 'idle', pendingPlanCode: null, pendingSince: null }),
      markPromptShown: (trigger, at = Date.now()) => set((s) => ({ promptShownAt: { ...s.promptShownAt, [trigger]: at } })),
      reset: () => set({ phase: 'idle', pendingPlanCode: null, pendingSince: null, promptShownAt: {} }),
    }),
    {
      name: 'nutriq.subscriptions.v1',
      storage: zustandStorage,
      // In-flight phases are not restored after a restart; a waiting verification is.
      partialize: (s) => ({
        promptShownAt: s.promptShownAt,
        pendingPlanCode: s.pendingPlanCode,
        pendingSince: s.pendingSince,
        phase: s.phase === 'awaiting_verification' || s.phase === 'store_pending' ? s.phase : 'idle',
      }),
    },
  ),
);

/** Automatic prompts (not ones the user asked for) appear at most once per cooldown per trigger. */
export function canShowPrompt(trigger: PaywallTrigger, now = Date.now()): boolean {
  const last = useSubscriptionStore.getState().promptShownAt[trigger];
  return !last || now - last >= PROMPT_COOLDOWN_MS;
}
