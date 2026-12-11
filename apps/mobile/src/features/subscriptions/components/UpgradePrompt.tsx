import { router } from 'expo-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { PaywallTrigger } from '../types';

/** Inline card shown where a locked feature would be. The user opens the paywall themselves. */
export function UpgradePrompt({ trigger, title, message, cta = 'See plans' }: { trigger: PaywallTrigger; title: string; message: string; cta?: string }) {
  const { spacing } = useTheme();
  return (
    <Card tone="secondary" style={{ gap: spacing.sm }}>
      <Text variant="h2">{title}</Text>
      <Text>{message}</Text>
      <Button title={cta} size="sm" onPress={() => openPaywall(trigger)} />
    </Card>
  );
}

export function openPaywall(trigger: PaywallTrigger): void {
  router.push({ pathname: '/subscriptions/paywall', params: { trigger } });
}
