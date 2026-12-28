import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { feedbackApi } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';
import type { FeedbackInput } from '@/types/api';

function deviceContext(): Pick<FeedbackInput, 'platform' | 'app_version'> {
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  const version = Constants.expoConfig?.version;
  return { platform, ...(version ? { app_version: version } : {}) };
}

export function useMyFeedback() {
  return useQuery({ queryKey: queryKeys.feedback, queryFn: ({ signal }) => feedbackApi.list({ signal }) });
}

/** Sends feedback with the platform and app version (no device identifiers). */
export function useSubmitFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FeedbackInput) => feedbackApi.submit({ ...deviceContext(), ...input }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.feedback }),
  });
}
