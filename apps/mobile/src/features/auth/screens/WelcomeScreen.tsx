import { router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

const POINTS = [
  { title: 'Personal to you', body: 'Your goals, budget, favourite foods and allergies shape every plan.' },
  { title: 'An assistant that listens', body: 'Chat about what you like to eat and get practical, local meal ideas.' },
  { title: 'You stay in control', body: 'Review and approve every meal before a plan becomes active.' },
];

export function WelcomeScreen() {
  const { spacing, colors } = useTheme();
  return (
    <Screen
      footer={
        <>
          <Button title="Create an account" onPress={() => router.push('/sign-up')} />
          <Button title="I already have an account" variant="ghost" onPress={() => router.push('/sign-in')} />
        </>
      }>
      <View style={{ gap: spacing.sm, marginTop: spacing.xxl }}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="h1" tone="inverse">
            N
          </Text>
        </View>
        <Text variant="display" accessibilityRole="header">
          Eat well, your way.
        </Text>
        <Text tone="secondary">NutriQ is your personal nutrition assistant. It builds practical meal programmes around the foods you already enjoy.</Text>
      </View>
      <View style={{ gap: spacing.md }}>
        {POINTS.map((p) => (
          <Card key={p.title} tone="secondary">
            <Text variant="bodyStrong">{p.title}</Text>
            <Text tone="secondary">{p.body}</Text>
          </Card>
        ))}
      </View>
      <Text variant="caption" tone="secondary" align="center">
        NutriQ offers general nutrition guidance, not medical advice.
      </Text>
    </Screen>
  );
}
