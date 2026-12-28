import { ListRow, ListSection } from '@/components/ui/List';

import { useNewsViewModel } from '../viewmodels/useNewsViewModel';

/** Which news a person gets. Meal reminders and account emails are separate. */
export function NewsSection() {
  const { state, actions } = useNewsViewModel();
  return (
    <ListSection title="News from NutriQ">
      <ListRow
        icon="bell"
        field="yolk"
        title="News notifications"
        subtitle="Food ideas, news and offers. Meal reminders are separate."
        disabled={state.disabled}
        toggle={{ value: state.push, onChange: actions.setPush }}
      />
      <ListRow
        icon="chat"
        field="leaf"
        title="Newsletters"
        subtitle={state.failed ? 'That could not be saved. Please try again.' : 'By email. Every one has an unsubscribe link.'}
        tone={state.failed ? 'warning' : 'default'}
        disabled={state.disabled}
        toggle={{ value: state.email, onChange: actions.setEmail }}
      />
    </ListSection>
  );
}
