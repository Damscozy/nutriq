import type { PreferencesInput, ProfilePatch, ProfileSection, ProfileSectionBodies } from '@/types/api';

import type { ProfileRepository } from '../repositories/ProfileRepository';

export interface FoodRef {
  id: string;
  name: string;
}

/** Adds an ingredient to avoid, in lower case and only once. */
export function addIngredient(list: string[], typed: string): string[] {
  const v = typed.trim().toLowerCase();
  return v && !list.includes(v) ? [...list, v] : list;
}

export function createProfileUseCases(repo: ProfileRepository) {
  return {
    get: (signal?: AbortSignal) => repo.get(signal),
    targets: (signal?: AbortSignal) => repo.targets(signal),
    preferences: (signal?: AbortSignal) => repo.preferences(signal),
    update: (patch: ProfilePatch) => repo.update(patch),
    updateSection: <S extends ProfileSection>(section: S, body: Partial<ProfileSectionBodies[S]>) => repo.updateSection(section, body),
    savePreferences: (preferences: PreferencesInput) => repo.savePreferences(preferences),
  };
}
