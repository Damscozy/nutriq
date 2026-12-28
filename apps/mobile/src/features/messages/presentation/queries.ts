import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';
import type { MessagePreferences } from '@/types/api';

import { messagePreferencesUseCases } from '../di';

export function useMessagePreferences() {
  return useQuery({
    queryKey: queryKeys.messagePreferences,
    queryFn: ({ signal }) => messagePreferencesUseCases.get(signal),
    staleTime: 60 * 60_000,
  });
}

export function useSetMessagePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: Omit<MessagePreferences, 'asked'>) => messagePreferencesUseCases.set(p),
    onSuccess: (saved) => qc.setQueryData(queryKeys.messagePreferences, saved),
  });
}
