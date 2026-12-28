import { Stack } from 'expo-router';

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
import { useTheme } from '@/theme';
import type { Profile, ProfileSection } from '@/types/api';
import { FoodsEditor } from '../components/FoodsEditor';

import { useEditSectionViewModel, useSectionFormViewModel } from '../viewmodels/useEditSectionViewModel';

export function EditSectionScreen() {
  const { state, actions } = useEditSectionViewModel();
  const { section, profile } = state;
  if (state.foods) return <FoodsEditor />;
  if (!section) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: state.title }} />
        <Text>That section does not exist.</Text>
      </Screen>
    );
  }
  if (!profile) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: state.title }} />
        {state.error ? <ErrorState error={state.error} onRetry={actions.retry} /> : <CardSkeleton />}
      </Screen>
    );
  }
  return <SectionForm section={section} profile={profile} />;
}

function SectionForm({ section, profile }: { section: ProfileSection; profile: Profile }) {
  const { spacing } = useTheme();
  const { state, actions } = useSectionFormViewModel(section, profile);
  const { answers, errors } = state;

  if (state.planNeedsCheck) {
    return (
      <Screen footer={<Button title="Done" onPress={actions.close} />}>
        <Stack.Screen options={{ headerShown: true, title: state.title }} />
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
        return <PersonalSection value={answers.personal} onChange={actions.change('personal')} errors={errors} />;
      case 'measurements':
        return (
          <MeasurementsSection
            value={answers.measurements}
            onChange={actions.change('measurements')}
            errors={errors}
            units={{ weight: profile.weight_unit, height: profile.height_unit }}
          />
        );
      case 'goals':
        return <GoalsSection value={answers.goals} onChange={actions.change('goals')} errors={errors} />;
      case 'activity':
        return <ActivitySection value={answers.activity} onChange={actions.change('activity')} errors={errors} />;
      case 'preferences':
        return <FoodPreferencesSection value={answers.preferences} onChange={actions.change('preferences')} errors={errors} />;
      case 'restrictions':
        return <RestrictionsSection value={answers.restrictions} onChange={actions.change('restrictions')} errors={errors} />;
      case 'allergies':
        return <AllergiesSection value={answers.allergies} onChange={actions.change('allergies')} errors={errors} />;
      case 'meal-routine':
        return <MealRoutineSection value={answers.mealRoutine} onChange={actions.change('mealRoutine')} errors={errors} />;
      case 'budget':
        return <BudgetSection value={answers.budget} onChange={actions.change('budget')} errors={errors} />;
    }
  })();

  return (
    <Screen keyboard footer={<Button title="Save changes" loading={state.saving} onPress={actions.save} />}>
      <Stack.Screen options={{ headerShown: true, title: state.title }} />
      <FormError message={state.formError} />
      {editor}
    </Screen>
  );
}
