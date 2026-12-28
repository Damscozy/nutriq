import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import {
  ActivitySection,
  AllergiesSection,
  BudgetSection,
  FoodPreferencesSection,
  GoalsSection,
  MealRoutineSection,
  MeasurementsSection,
  PersonalSection,
  RestrictionsSection,
} from '@/features/onboarding/presentation/components/sections';
import { answersFromProfile, normaliseRoutine, normaliseServerErrors } from '@/features/onboarding/domain/usecases/steps';
import type { FieldErrors, OnboardingAnswers } from '@/features/onboarding/domain/models/onboarding';
import {
  validateActivity,
  validateAllergies,
  validateBudget,
  validateGoals,
  validateMealRoutine,
  validateMeasurements,
  validatePersonal,
  validateRestrictions,
} from '@/features/onboarding/domain/validators/sections';
import { ApiError } from '@/core/domain/errors';
import { useTheme } from '@/theme';
import type { Profile, ProfileSection } from '@/types/api';
import { deviceTimezone } from '@/utils/format';
import { FoodsEditor } from '../components/FoodsEditor';
import { useProfile, useUpdateSection } from '../queries';

/** Profile section → onboarding answer key, title and validator. */
const SECTIONS: Record<ProfileSection, { key: keyof OnboardingAnswers; title: string; validate: (v: never) => FieldErrors }> = {
  personal: { key: 'personal', title: 'About you', validate: validatePersonal as (v: never) => FieldErrors },
  measurements: { key: 'measurements', title: 'Measurements', validate: validateMeasurements as (v: never) => FieldErrors },
  goals: { key: 'goals', title: 'Goals', validate: validateGoals as (v: never) => FieldErrors },
  activity: { key: 'activity', title: 'Activity', validate: validateActivity as (v: never) => FieldErrors },
  preferences: { key: 'preferences', title: 'Food preferences', validate: () => ({}) },
  restrictions: { key: 'restrictions', title: 'Dietary restrictions', validate: validateRestrictions as (v: never) => FieldErrors },
  allergies: { key: 'allergies', title: 'Allergies', validate: validateAllergies as (v: never) => FieldErrors },
  'meal-routine': { key: 'mealRoutine', title: 'Meal routine', validate: validateMealRoutine as (v: never) => FieldErrors },
  budget: { key: 'budget', title: 'Budget', validate: validateBudget as (v: never) => FieldErrors },
};

export function isProfileSection(s: string): s is ProfileSection {
  return s in SECTIONS;
}

export function EditSectionScreen() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const profile = useProfile();
  if (section === 'foods') return <FoodsEditor />;
  if (!section || !isProfileSection(section)) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Profile' }} />
        <Text>That section does not exist.</Text>
      </Screen>
    );
  }
  if (!profile.data) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: SECTIONS[section].title }} />
        {profile.isError ? <ErrorState error={profile.error} onRetry={() => void profile.refetch()} /> : <CardSkeleton />}
      </Screen>
    );
  }
  return <SectionForm section={section} profile={profile.data} />;
}

function SectionForm({ section, profile }: { section: ProfileSection; profile: Profile }) {
  const { spacing } = useTheme();
  const meta = SECTIONS[section];
  // Meal times follow the device's time zone, as in onboarding.
  const [answers, setAnswers] = useState<OnboardingAnswers>(() => answersFromProfile(profile, section === 'meal-routine' ? deviceTimezone() : profile.timezone));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [flagged, setFlagged] = useState(false);
  const update = useUpdateSection(section);
  const value = answers[meta.key];
  const onChange = <K extends keyof OnboardingAnswers>(key: K) => (patch: Partial<OnboardingAnswers[K]>) =>
    setAnswers((a) => ({ ...a, [key]: { ...a[key], ...patch } }));

  const save = () => {
    if (update.isPending) return;
    const e = meta.validate(value as never);
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length) {
      setFormError('Please check the highlighted answers.');
      return;
    }
    let body: object = value;
    if (section === 'meal-routine') body = normaliseRoutine(answers.mealRoutine);
    if (section === 'allergies' && answers.allergies.allergy_status !== 'has_allergies') body = { ...answers.allergies, allergies: [] };
    update.mutate(body as never, {
      onSuccess: (res) => {
        if (res.plans_flagged.length > 0) setFlagged(true);
        else router.back();
      },
      onError: (err) => {
        if (err instanceof ApiError && err.status === 422) {
          setErrors(normaliseServerErrors(err.details));
          setFormError(err.message);
        } else setFormError(err instanceof ApiError ? err.userMessage : 'Something went wrong. Please try again.');
      },
    });
  };

  if (flagged) {
    return (
      <Screen footer={<Button title="Done" onPress={() => router.back()} />}>
        <Stack.Screen options={{ headerShown: true, title: meta.title }} />
        <Card tone="secondary" style={{ gap: spacing.xs }}>
          <Text variant="h2">Saved. Your plan needs a check</Text>
          <Text>Your active meal plan was made before this change. Review it from My Plan so it matches your restrictions and allergies.</Text>
        </Card>
      </Screen>
    );
  }

  const editor = (() => {
    switch (section) {
      case 'personal':
        return <PersonalSection value={answers.personal} onChange={onChange('personal')} errors={errors} />;
      case 'measurements':
        return (
          <MeasurementsSection
            value={answers.measurements}
            onChange={onChange('measurements')}
            errors={errors}
            units={{ weight: profile.weight_unit, height: profile.height_unit }}
          />
        );
      case 'goals':
        return <GoalsSection value={answers.goals} onChange={onChange('goals')} errors={errors} />;
      case 'activity':
        return <ActivitySection value={answers.activity} onChange={onChange('activity')} errors={errors} />;
      case 'preferences':
        return <FoodPreferencesSection value={answers.preferences} onChange={onChange('preferences')} errors={errors} />;
      case 'restrictions':
        return <RestrictionsSection value={answers.restrictions} onChange={onChange('restrictions')} errors={errors} />;
      case 'allergies':
        return <AllergiesSection value={answers.allergies} onChange={onChange('allergies')} errors={errors} />;
      case 'meal-routine':
        return <MealRoutineSection value={answers.mealRoutine} onChange={onChange('mealRoutine')} errors={errors} />;
      case 'budget':
        return <BudgetSection value={answers.budget} onChange={onChange('budget')} errors={errors} />;
    }
  })();

  return (
    <Screen keyboard footer={<Button title="Save changes" loading={update.isPending} onPress={save} />}>
      <Stack.Screen options={{ headerShown: true, title: meta.title }} />
      <FormError message={formError} />
      {editor}
    </Screen>
  );
}
