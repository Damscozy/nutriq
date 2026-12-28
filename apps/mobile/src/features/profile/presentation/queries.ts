import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { foodUseCases } from '@/features/foods/di';
import { queryKeys } from '@/services/query/client';
import type { PreferencesInput, ProfilePatch, ProfileSection, ProfileSectionBodies, ProfileUpdateResponse } from '@/types/api';

import { profileUseCases } from '../di';

export function useProfile() {
  return useQuery({ queryKey: queryKeys.profile, queryFn: ({ signal }) => profileUseCases.get(signal) });
}

export function useTargets() {
  return useQuery({ queryKey: queryKeys.targets, queryFn: ({ signal }) => profileUseCases.targets(signal) });
}

export function usePreferencesQuery() {
  return useQuery({ queryKey: queryKeys.preferences, queryFn: ({ signal }) => profileUseCases.preferences(signal) });
}

function useApplyProfileUpdate() {
  const qc = useQueryClient();
  return (res: ProfileUpdateResponse) => {
    qc.setQueryData(queryKeys.profile, res.profile);
    void qc.invalidateQueries({ queryKey: queryKeys.targets });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    // Food lists and details carry the user's eligibility result: recompute it after any profile change.
    void qc.invalidateQueries({ queryKey: ['foods'] });
    if (res.plans_flagged.length > 0) void qc.invalidateQueries({ queryKey: ['mealPlans'] });
  };
}

/** App settings (theme, water target). */
export function useUpdateProfile() {
  const apply = useApplyProfileUpdate();
  return useMutation({ mutationFn: (patch: ProfilePatch) => profileUseCases.update(patch), onSuccess: apply });
}

/** Saves one profile section. Restriction or allergy changes flag active plans for revalidation on the server. */
export function useUpdateSection<S extends ProfileSection>(section: S) {
  const apply = useApplyProfileUpdate();
  return useMutation({
    mutationFn: (body: Partial<ProfileSectionBodies[S]>) => profileUseCases.updateSection(section, body),
    onSuccess: apply,
  });
}

export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (prefs: PreferencesInput) => profileUseCases.savePreferences(prefs),
    onSuccess: (res) => {
      qc.setQueryData(queryKeys.preferences, res.preferences);
      // Exclusions and intolerances change food eligibility; favourites change the favourite flags.
      void qc.invalidateQueries({ queryKey: ['foods'] });
      if (res.plans_flagged.length > 0) void qc.invalidateQueries({ queryKey: ['mealPlans'] });
    },
  });
}

export function useFoodsByIds(ids: string[]) {
  return useQuery({
    queryKey: queryKeys.foods({ ids }),
    queryFn: ({ signal }) => foodUseCases.byIds(ids, signal),
    enabled: ids.length > 0,
    staleTime: 30 * 60_000,
  });
}

export function useFoodSearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: queryKeys.foods({ q: term }),
    queryFn: ({ signal }) => foodUseCases.quickSearch(term, signal),
    enabled: term.length >= 2,
    staleTime: 5 * 60_000,
  });
}

/** Popular local foods shown before the user types. */
export function usePopularFoods(country: string) {
  return useQuery({
    queryKey: queryKeys.foods({ country, limit: 30 }),
    queryFn: ({ signal }) => foodUseCases.commonIn(country, signal),
    staleTime: 30 * 60_000,
  });
}
