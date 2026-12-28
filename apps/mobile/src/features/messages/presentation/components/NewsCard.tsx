import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

import { useNewsViewModel } from '../viewmodels/useNewsViewModel';

/** Asks once, on Home, whether NutriQ may send news. Without a yes nothing is sent. */
export function NewsCard() {
  const { spacing } = useTheme();
  const { state, actions } = useNewsViewModel();
  if (!state.asking) return null;
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="bodyStrong" accessibilityRole="header">
            Hear from NutriQ?
          </Text>
          <Text tone="secondary">Food ideas, news and offers, by notification and email. You can change this in Profile.</Text>
        </View>
        <Sticker name="bell" size={64} tilt={6} />
      </View>
      {state.failed ? <Text tone="error">That could not be saved. Please try again.</Text> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button title="Yes, please" size="sm" fullWidth={false} disabled={state.saving} onPress={() => actions.answer(true)} />
        <Button title="No, thanks" size="sm" variant="ghost" fullWidth={false} disabled={state.saving} onPress={() => actions.answer(false)} />
      </View>
    </Card>
  );
}
