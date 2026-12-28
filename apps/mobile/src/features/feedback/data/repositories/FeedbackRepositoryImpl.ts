import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { feedbackApi } from '@/services/api/endpoints';
import type { FeedbackInput } from '@/types/api';

import type { FeedbackRepository } from '../../domain/repositories/FeedbackRepository';

function deviceContext(): Pick<FeedbackInput, 'platform' | 'app_version'> {
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  const version = Constants.expoConfig?.version;
  return { platform, ...(version ? { app_version: version } : {}) };
}

export const feedbackRepository: FeedbackRepository = {
  mine: async (signal) => (await feedbackApi.list({ signal })).items,
  submit: async (input) => {
    await feedbackApi.submit({ ...deviceContext(), ...input });
  },
};
