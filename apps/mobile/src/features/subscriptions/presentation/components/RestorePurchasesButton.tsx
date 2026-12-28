import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { useRestorePurchasesViewModel } from '../viewmodels/useRestorePurchasesViewModel';

/** Restore through the store, then show what the server confirmed. */
export function RestorePurchasesButton({ disabled }: { disabled?: boolean }) {
  const { spacing } = useTheme();
  const { state, actions } = useRestorePurchasesViewModel();
  const { result } = state;
  return (
    <View style={{ gap: spacing.xs }}>
      <Button title="Restore purchases" variant="ghost" loading={state.restoring} disabled={disabled} onPress={actions.restore} />
      {result ? (
        <Text variant="caption" align="center" tone={result.failed ? 'error' : 'secondary'} accessibilityLiveRegion="polite">
          {result.message}
        </Text>
      ) : null}
    </View>
  );
}
