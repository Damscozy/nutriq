import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { foodsApi, onboardingApi } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';
import { useSessionStore } from '@/stores/session-store';
import { deviceTimezone } from '@/utils/format';
import { buildSubmission, hydrateDraft, type OnboardingDraft } from './model';
import { useOnboardingStore } from './store';

/**
 * Loads the server copy of the onboarding draft once and keeps whichever is newer (resume across devices).
 * Returns true once the draft is ready to render.
 */
export function useOnboardingBootstrap(): { ready: boolean } {
  const user = useSessionStore((s) => s.user);
  const store = useOnboardingStore();
  const q = useQuery({ queryKey: queryKeys.onboarding, queryFn: ({ signal }) => onboardingApi.get<Partial<OnboardingDraft>>({ signal }), enabled: !!user });
  const initialised = useRef(false);

  useEffect(() => {
    if (user && !initialised.current) {
      initialised.current = true;
      store.init(user.id, user.first_name);
    }
  }, [user, store]);

  useEffect(() => {
    if (!user || store.hydratedFromServer || q.isPending) return;
    if (q.data) {
      const serverTime = Date.parse(q.data.updated_at);
      const hasServerData = q.data.data && Object.keys(q.data.data).length > 0;
      if (hasServerData && serverTime > store.updatedAt) {
        store.replace(q.data.current_step, hydrateDraft(q.data.data, user.first_name), serverTime);
      }
    }
    store.markHydrated(); // also when offline/failed: the local draft is still usable
  }, [user, q.isPending, q.data, store]);

  return { ready: store.hydratedFromServer };
}

/** Saves progress to the server whenever the step changes (best effort; the local copy is authoritative offline). */
export function useSyncProgress() {
  const step = useOnboardingStore((s) => s.step);
  const ready = useOnboardingStore((s) => s.hydratedFromServer);
  useEffect(() => {
    if (!ready) return;
    const { draft } = useOnboardingStore.getState();
    void onboardingApi.save(step, draft).catch(() => undefined);
  }, [step, ready]);
}

export function useCompleteOnboarding() {
  const setUser = useSessionStore((s) => s.setUser);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (draft: OnboardingDraft) => onboardingApi.complete(buildSubmission(draft, deviceTimezone())),
    onSuccess: (res) => {
      qc.setQueryData(queryKeys.profile, res.profile);
      qc.setQueryData(queryKeys.preferences, res.preferences);
      qc.setQueryData(queryKeys.targets, res.targets);
      useOnboardingStore.getState().reset();
      setUser(res.user);
    },
  });
}

export function useFoodSearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: queryKeys.foods({ q: term }),
    queryFn: ({ signal }) => foodsApi.list({ q: term, limit: 15 }, { signal }),
    enabled: term.length >= 2,
    staleTime: 5 * 60_000,
  });
}

/** Popular local foods shown before the user types. */
export function usePopularFoods(country: string) {
  return useQuery({
    queryKey: queryKeys.foods({ country, limit: 30 }),
    queryFn: ({ signal }) => foodsApi.list({ country, limit: 30 }, { signal }),
    staleTime: 30 * 60_000,
  });
}
