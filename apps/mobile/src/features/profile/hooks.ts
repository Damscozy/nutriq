import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { assistantApi, profileApi } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';
import type { ProfilePatch } from '@/types/api';

export function useProfile() {
  return useQuery({ queryKey: queryKeys.profile, queryFn: ({ signal }) => profileApi.get({ signal }) });
}

export function useTargets() {
  return useQuery({ queryKey: queryKeys.targets, queryFn: ({ signal }) => profileApi.targets({ signal }) });
}

export function usePreferencesQuery() {
  return useQuery({ queryKey: queryKeys.preferences, queryFn: ({ signal }) => profileApi.getPreferences({ signal }) });
}

export function useAssistantStatus() {
  return useQuery({ queryKey: queryKeys.assistantStatus, queryFn: ({ signal }) => assistantApi.status({ signal }), staleTime: 5 * 60_000 });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: ProfilePatch) => profileApi.patch(patch),
    onSuccess: ({ profile }) => {
      qc.setQueryData(queryKeys.profile, profile);
      void qc.invalidateQueries({ queryKey: queryKeys.targets });
    },
  });
}
