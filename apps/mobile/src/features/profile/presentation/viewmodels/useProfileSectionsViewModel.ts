import { router, type Href } from 'expo-router';

import { useAppFeature } from '@/features/experiments/presentation/queries';
import { answersFromProfile } from '@/features/onboarding/domain/usecases/steps';
import { summarise, type SummaryRow } from '@/features/onboarding/domain/usecases/summary';
import type { Profile, ProfileSection } from '@/types/api';

import { usePreferencesQuery } from '../queries';

const values = (rows: SummaryRow[]) => rows.map((r) => r.value).join(' · ');
const count = (n = 0) => (n === 1 ? '1 food' : `${n} foods`);

/** One line about each part of the profile. */
export function useProfileSectionsViewModel(p: Profile) {
  const prefs = usePreferencesQuery().data;
  const showSuggestions = useAppFeature('recommendations');
  const showHousehold = useAppFeature('households');
  const s = summarise(answersFromProfile(p, p.timezone));
  const [restrictions, allergies] = s.restrictions;
  const allergiesMissing = p.allergy_status === 'unknown';
  const avoiding = prefs?.excluded_ingredients.length ? ` · Avoiding ${prefs.excluded_ingredients.join(', ')}` : '';
  return {
    state: {
      // The name is at the top of the page.
      personal: values(s.personal.slice(1, 4)),
      measurements: s.measurements.map((r) => `${r.label} ${r.value}`).join(' · '),
      goals: s.goals[0]!.value,
      activity: s.activity[0]!.value,
      allergiesMissing,
      allergies: allergiesMissing ? 'Tell us about allergies before generating a meal plan.' : allergies!.value,
      restrictions: restrictions!.value,
      preferences: s.preferences[0]!.value,
      foods: `${count(prefs?.favourite_food_ids.length)} liked · ${count(prefs?.disliked_food_ids.length)} disliked${avoiding}`,
      routine: s.routine[0]!.value,
      budget: values(s.budget),
      showSuggestions,
      showHousehold,
    },
    actions: {
      edit: (section: ProfileSection | 'foods') => () => router.push(`/profile/${section}` as Href),
      openRecommendations: () => router.push('/recommendations'),
      openHousehold: () => router.push('/household'),
    },
  };
}
