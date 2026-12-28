import { profileApi } from '@/services/api/endpoints';

import type { ProfileRepository } from '../../domain/repositories/ProfileRepository';

export const profileRepository: ProfileRepository = {
  get: (signal) => profileApi.get({ signal }),
  targets: (signal) => profileApi.targets({ signal }),
  preferences: (signal) => profileApi.getPreferences({ signal }),
  update: (patch) => profileApi.patch(patch),
  updateSection: (section, body) => profileApi.updateSection(section, body),
  savePreferences: (preferences) => profileApi.putPreferences(preferences),
};
