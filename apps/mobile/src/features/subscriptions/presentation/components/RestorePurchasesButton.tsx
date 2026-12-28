import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { useRestorePurchases } from '../hooks/usePurchase';

/** Restore through the store, then show what the server confirmed. */
export function RestorePurchasesButton({ disabled }: { disabled?: boolean }) {
  const { spacing } = useTheme();
  const { restore, restoring, result } = useRestorePurchases();
  return (
    <View style={{ gap: spacing.xs }}>
      <Button title="Restore purchases" variant="ghost" loading={restoring} disabled={disabled} onPress={() => void restore()} />
      {result ? (
        <Text variant="caption" align="center" tone={result.kind === 'error' ? 'error' : 'secondary'} accessibilityLiveRegion="polite">
          {result.kind === 'restored'
            ? `Restored. You have NutriQ ${result.status.tier_name}.`
            : result.kind === 'nothing'
              ? 'No active subscription was found for your store account.'
              : result.message}
        </Text>
      ) : null}
    </View>
  );
}
