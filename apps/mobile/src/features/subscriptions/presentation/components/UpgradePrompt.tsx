import { router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { PaywallTrigger } from '../../domain/models/subscription';
import { TRIGGER_LOOK } from '../look';

/** Inline card shown where a locked feature would be. The user opens the paywall themselves. */
export function UpgradePrompt({ trigger, title, message, cta = 'See plans' }: { trigger: PaywallTrigger; title: string; message: string; cta?: string }) {
  const { fields, spacing } = useTheme();
  const look = TRIGGER_LOOK[trigger];
  return (
    <Card style={{ gap: spacing.sm, backgroundColor: fields[look.field] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Text variant="h2" style={{ flex: 1 }}>
          {title}
        </Text>
        <Sticker name={look.sticker} size={56} tilt={6} />
      </View>
      <Text>{message}</Text>
      <Button title={cta} size="sm" onPress={() => openPaywall(trigger)} />
    </Card>
  );
}

export function openPaywall(trigger: PaywallTrigger): void {
  router.push({ pathname: '/subscriptions/paywall', params: { trigger } });
}
