import type { NutritionTargets, Preferences, PreferencesInput, PreferencesUpdateResponse, Profile, ProfilePatch, ProfileSection, ProfileSectionBodies, ProfileUpdateResponse } from '@/types/api';

export interface ProfileRepository {
  get(signal?: AbortSignal): Promise<Profile>;
  targets(signal?: AbortSignal): Promise<NutritionTargets>;
  preferences(signal?: AbortSignal): Promise<Preferences>;
  update(patch: ProfilePatch): Promise<ProfileUpdateResponse>;
  updateSection<S extends ProfileSection>(section: S, body: Partial<ProfileSectionBodies[S]>): Promise<ProfileUpdateResponse>;
  savePreferences(preferences: PreferencesInput): Promise<PreferencesUpdateResponse>;
}
