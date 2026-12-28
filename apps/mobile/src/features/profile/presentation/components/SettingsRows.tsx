import { ListRow } from '@/components/ui/List';

import { useUpdateRowViewModel } from '@/features/updates/presentation/viewmodels/useUpdateRowViewModel';
import { useAnalyticsRowViewModel } from '../viewmodels/useAnalyticsRowViewModel';

/** Checks for a new version, and restarts into it once it has downloaded. */
export function UpdateRow() {
  const { state, actions } = useUpdateRowViewModel();
  return (
    <ListRow
      icon="phone"
      field="peach"
      title="App updates"
      subtitle={state.subtitle}
      full
      action={state.action}
      disabled={state.busy}
      onPress={actions.press}
    />
  );
}

/** Opt out of product analytics. Turning it off also deletes the usage events already collected. */
export function AnalyticsRow() {
  const { state, actions } = useAnalyticsRowViewModel();
  return (
    <ListRow
      icon="chart"
      field="sky"
      title="Share usage data"
      subtitle="Which screens and features you use, never your health or food data. Turning it off deletes what was collected."
      disabled={state.disabled}
      toggle={{ value: state.enabled, onChange: actions.setEnabled }}
    />
  );
}
