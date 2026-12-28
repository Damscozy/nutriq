import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

import { useWelcomeViewModel } from '../viewmodels/useWelcomeViewModel';

/** Shown once on Home right after "Complete My Profile". */
export function WelcomeCard({ firstName }: { firstName?: string }) {
  const { spacing } = useTheme();
  const { state, actions } = useWelcomeViewModel();
  if (!state.visible) return null;
  return (
    <Card tone="secondary" style={{ gap: spacing.sm }}>
      <Text variant="h2" accessibilityRole="header">
        Welcome to NutriQ{firstName ? `, ${firstName}` : ''}!
      </Text>
      <Text>Your profile is set up. When you’re ready, create your first meal plan. You’ll review every meal before anything becomes active.</Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button title="Create my first plan" fullWidth={false} onPress={actions.createPlan} />
        <Button title="Maybe later" variant="ghost" fullWidth={false} onPress={actions.dismiss} />
      </View>
    </Card>
  );
}
