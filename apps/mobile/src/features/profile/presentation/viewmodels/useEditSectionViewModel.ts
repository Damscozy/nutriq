import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import type { FieldErrors, OnboardingAnswers } from '@/features/onboarding/domain/models/onboarding';
import { answersFromProfile } from '@/features/onboarding/domain/usecases/steps';
import type { Profile, ProfileSection } from '@/types/api';
import { deviceTimezone } from '@/utils/format';

import { isProfileSection, saveFailure, sectionBody, sectionTitle, validateSection } from '../../domain/usecases/sections';
import { useProfile, useUpdateSection } from '../queries';

export function useEditSectionViewModel() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const profile = useProfile();
  const known = section && isProfileSection(section) ? section : null;
  return {
    state: {
      foods: section === 'foods',
      section: known,
      title: known ? sectionTitle(known) : 'Profile',
      profile: profile.data,
      error: profile.isError ? profile.error : null,
    },
    actions: { retry: () => void profile.refetch() },
  };
}

export function useSectionFormViewModel(section: ProfileSection, profile: Profile) {
  // Meal times follow the device's time zone, as in onboarding.
  const [answers, setAnswers] = useState<OnboardingAnswers>(() => answersFromProfile(profile, section === 'meal-routine' ? deviceTimezone() : profile.timezone));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [planNeedsCheck, setPlanNeedsCheck] = useState(false);
  const update = useUpdateSection(section);

  const save = () => {
    if (update.isPending) return;
    const found = validateSection(section, answers);
    setErrors(found);
    const invalid = Object.keys(found).length > 0;
    setFormError(invalid ? 'Please check the highlighted answers.' : null);
    if (invalid) return;
    update.mutate(sectionBody(section, answers) as never, {
      onSuccess: (res) => {
        if (res.plans_flagged.length > 0) setPlanNeedsCheck(true);
        else router.back();
      },
      onError: (e) => {
        const failure = saveFailure(e);
        if (failure.fields) setErrors(failure.fields);
        setFormError(failure.message);
      },
    });
  };
  return {
    state: { title: sectionTitle(section), answers, errors, formError, planNeedsCheck, saving: update.isPending },
    actions: {
      change:
        <K extends keyof OnboardingAnswers>(key: K) =>
        (patch: Partial<OnboardingAnswers[K]>) =>
          setAnswers((a) => ({ ...a, [key]: { ...a[key], ...patch } })),
      save,
      close: () => router.back(),
    },
  };
}
