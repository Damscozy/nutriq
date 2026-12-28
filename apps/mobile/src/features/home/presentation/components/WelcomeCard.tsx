import { router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useOnboardingStore } from '@/features/onboarding/presentation/state/onboarding-store';
import { useTheme } from '@/theme';

/** Shown once on Home right after "Complete My Profile". */
export function WelcomeCard({ firstName }: { firstName?: string }) {
  const { spacing } = useTheme();
  const show = useOnboardingStore((s) => s.welcomePending);
  const dismiss = useOnboardingStore((s) => s.dismissWelcome);
  if (!show) return null;
  return (
    <Card tone="secondary" style={{ gap: spacing.sm }}>
      <Text variant="h2" accessibilityRole="header">
        Welcome to NutriQ{firstName ? `, ${firstName}` : ''}!
      </Text>
      <Text>Your profile is set up. When you’re ready, create your first meal plan. You’ll review every meal before anything becomes active.</Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button
          title="Create my first plan"
          fullWidth={false}
          onPress={() => {
            dismiss();
            router.push('/plan/generate');
          }}
        />
        <Button title="Maybe later" variant="ghost" fullWidth={false} onPress={dismiss} />
      </View>
    </Card>
  );
}
