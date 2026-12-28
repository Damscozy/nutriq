import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { onboardingApi } from '@/services/api/endpoints';
import { ApiError } from '@/core/domain/errors';
import { queryKeys } from '@/services/query/client';
import { useIsOnline } from '@/stores/network-store';
import { deviceTimezone } from '@/utils/format';
import { answersFromProfile, emptyAnswers, normaliseServerErrors, REVIEW_STEP, stepBody } from '../domain/usecases/steps';
import { useOnboardingStore } from './state/onboarding-store';
import type { OnboardingCompleteResponse } from '@/types/api';

import type { FieldErrors } from '../domain/models/onboarding';

/**
 * Loads saved progress from the server and decides where to resume. Answers that were typed on this device but
 * never reached the server win over the server copy for their steps; everything else comes from the server.
 */
export function useOnboardingBootstrap(): { ready: boolean } {
  const user = useSessionStore((s) => s.user);
  const q = useQuery({
    queryKey: queryKeys.onboarding,
    queryFn: ({ signal }) => onboardingApi.get({ signal }),
    enabled: !!user,
    retry: 1,
    gcTime: 0,
  });
  const ready = useOnboardingStore((s) => !!user && s.bootstrappedFor === user.id);
  const online = useIsOnline();
  // Offline (or a paused query) must not leave the user on a spinner: fall back to what is on the device.
  const waiting = q.isPending && online && q.fetchStatus !== 'paused';

  useEffect(() => {
    if (!user || ready || waiting) return;
    const local = useOnboardingStore.getState();
    const mine = local.userId === user.id && local.answers != null;
    const tz = deviceTimezone();
    if (mine && local.unsynced.length > 0) {
      // Unsaved local work exists: keep it, and let the sync hook push it.
    } else if (q.data) {
      local.start({
        userId: user.id,
        step: q.data.current_step,
        answers: answersFromProfile(q.data.profile, tz),
        completedSteps: q.data.completed_steps,
      });
    } else if (!mine) {
      // Offline on first launch: start from scratch locally; steps sync when the connection returns.
      local.start({ userId: user.id, step: 1, answers: emptyAnswers(user.full_name, tz), completedSteps: [] });
    }
    local.markBootstrapped(user.id);
  }, [user, ready, waiting, q.data]);

  return { ready };
}

export type SaveOutcome = { kind: 'saved' } | { kind: 'offline' } | { kind: 'invalid'; errors: FieldErrors } | { kind: 'failed'; message: string };

/** Saves one step to the server. Network failures keep the answers on the device and mark the step unsynced. */
export function useSaveStep() {
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const save = async (step: number, opts?: { skip?: boolean }): Promise<SaveOutcome> => {
    if (inFlight.current) return { kind: 'failed', message: 'Already saving' };
    const { answers, markSaved, markUnsynced } = useOnboardingStore.getState();
    if (!answers) return { kind: 'failed', message: 'Still loading' };
    inFlight.current = true;
    setPending(true);
    try {
      const body = opts?.skip ? {} : stepBody(step, answers);
      await onboardingApi.saveStep(step as never, body as never);
      markSaved(step);
      return { kind: 'saved' };
    } catch (e) {
      if (e instanceof ApiError && e.isNetwork) {
        markUnsynced(step);
        return { kind: 'offline' };
      }
      if (e instanceof ApiError && e.status === 422 && Object.keys(e.details).length > 0) {
        return { kind: 'invalid', errors: normaliseServerErrors(e.details) };
      }
      return { kind: 'failed', message: e instanceof ApiError ? e.userMessage : 'Something went wrong. Please try again.' };
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };
  return { save, pending };
}

/** Pushes steps saved only on this device once the connection is back, oldest first. */
export function useSyncUnsynced() {
  const online = useIsOnline();
  const unsynced = useOnboardingStore((s) => s.unsynced);
  const running = useRef(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (!online || unsynced.length === 0 || running.current) return;
    running.current = true;
    setSyncing(true);
    void (async () => {
      try {
        for (const step of [...unsynced]) {
          const { answers, markSaved, markRejected } = useOnboardingStore.getState();
          if (!answers) break;
          try {
            await onboardingApi.saveStep(step as never, stepBody(step, answers) as never);
            markSaved(step);
          } catch (e) {
            if (e instanceof ApiError && e.isNetwork) break;
            markRejected(step, e instanceof ApiError ? e.message : 'This step could not be saved.');
          }
        }
      } finally {
        running.current = false;
        setSyncing(false);
      }
    })();
  }, [online, unsynced]);

  return { syncing, pendingCount: unsynced.length };
}

/** "Complete My Profile": the server checks required answers, marks onboarding done and returns the user. */
/**
 * Completes onboarding on the server. The app stays on the onboarding screen to show the plan summary; call
 * `enterApp` (from "Go to dashboard") to switch to the main app.
 */
export function useCompleteOnboarding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => onboardingApi.complete(),
    onSuccess: (res) => {
      qc.setQueryData(queryKeys.profile, res.profile);
      qc.setQueryData(queryKeys.targets, res.targets);
    },
  });
}

export function useEnterApp() {
  const setUser = useSessionStore((s) => s.setUser);
  return (res: OnboardingCompleteResponse) => {
    useOnboardingStore.getState().finish();
    setUser(res.user);
  };
}

export { REVIEW_STEP };
