import { router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Orb } from '@/components/ui/Decor';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

const POINTS = [
  { icon: '🎯', title: 'Personal to you', body: 'Your goals, budget, favourite foods and allergies shape every plan.' },
  { icon: '💬', title: 'An assistant that listens', body: 'Chat about what you like to eat and get practical, local meal ideas.' },
  { icon: '✅', title: 'You stay in control', body: 'Review and approve every meal before a plan becomes active.' },
];

export function WelcomeScreen() {
  const { spacing, colors, radii } = useTheme();
  return (
    <Screen
      footer={
        <>
          <Button title="Create an account" onPress={() => router.push('/sign-up')} />
          <Button title="I already have an account" variant="ghost" onPress={() => router.push('/sign-in')} />
        </>
      }>
      <View style={{ gap: spacing.md, marginTop: spacing.xxl, alignItems: 'center' }}>
        <Orb size={96} />
        <Text variant="label" tone="primary" align="center">
          NutriQ
        </Text>
        <Text variant="display" align="center" accessibilityRole="header">
          Eat well, your way.
        </Text>
        <Text tone="secondary" align="center">
          NutriQ is your personal nutrition assistant. It builds practical meal programmes around the foods you already enjoy.
        </Text>
      </View>
      <View style={{ gap: spacing.md }}>
        {POINTS.map((p) => (
          <Card key={p.title} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ width: 44, height: 44, borderRadius: radii.pill, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 20, lineHeight: 26 }}>{p.icon}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{p.title}</Text>
              <Text tone="secondary">{p.body}</Text>
            </View>
          </Card>
        ))}
      </View>
      <Text variant="caption" tone="secondary" align="center">
        NutriQ offers general nutrition guidance, not medical advice.
      </Text>
    </Screen>
  );
}
