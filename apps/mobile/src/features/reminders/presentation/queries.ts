import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';
import type { ReminderSettings } from '@/types/api';

import { reminderUseCases } from '../di';

export function useReminderSettings() {
  return useQuery({ queryKey: queryKeys.reminders, queryFn: ({ signal }) => reminderUseCases.settings(signal) });
}

export function useSaveReminderSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: ReminderSettings) => reminderUseCases.saveSettings(s),
    onSuccess: (s) => qc.setQueryData(queryKeys.reminders, s),
  });
}
