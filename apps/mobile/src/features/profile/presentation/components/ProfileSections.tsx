import { ListRow, ListSection } from '@/components/ui/List';
import type { Profile } from '@/types/api';

import { useProfileSectionsViewModel } from '../viewmodels/useProfileSectionsViewModel';

/** Everything the person told us, one row each. */
export function ProfileSections({ profile: p }: { profile: Profile }) {
  const { state, actions } = useProfileSectionsViewModel(p);
  const { edit } = actions;
  return (
    <>
      <ListSection title="About you">
        <ListRow icon="person" field="peach" title="Personal details" subtitle={state.personal} onPress={edit('personal')} />
        <ListRow icon="scale" field="lilac" title="Measurements" subtitle={state.measurements} onPress={edit('measurements')} />
        <ListRow icon="target" field="yolk" title="Goals" subtitle={state.goals} onPress={edit('goals')} />
        <ListRow icon="muscle" field="sky" title="Activity" subtitle={state.activity} onPress={edit('activity')} />
      </ListSection>
      <ListSection title="Food and meals">
        <ListRow
          icon="alert"
          field="peach"
          title="Allergies"
          subtitle={state.allergies}
          tone={state.allergiesMissing ? 'warning' : 'default'}
          full
          onPress={edit('allergies')}
        />
        <ListRow icon="leaf" field="leaf" title="Dietary restrictions" subtitle={state.restrictions} full onPress={edit('restrictions')} />
        <ListRow icon="plate" field="lilac" title="Food preferences" subtitle={state.preferences} onPress={edit('preferences')} />
        <ListRow
          icon="heart"
          field="sky"
          title="Favourites and avoided foods"
          subtitle={state.foods}
          onPress={edit('foods')}
        />
        <ListRow icon="calendar" field="yolk" title="Meal routine" subtitle={state.routine} full onPress={edit('meal-routine')} />
        <ListRow icon="wallet" field="leaf" title="Budget" subtitle={state.budget} onPress={edit('budget')} />
        {state.showSuggestions ? (
          <ListRow icon="star" field="lilac" title="Food suggestions" subtitle="Foods picked for you" onPress={actions.openRecommendations} />
        ) : null}
        {state.showHousehold ? (
          <ListRow icon="pot" field="peach" title="Household" subtitle="Foods for everyone you cook for" onPress={actions.openHousehold} />
        ) : null}
      </ListSection>
    </>
  );
}
