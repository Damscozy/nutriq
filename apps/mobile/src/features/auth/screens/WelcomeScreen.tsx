import { router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Mascot } from '@/components/ui/Mascot';
import { Appear, Pop } from '@/components/ui/motion';
import { Screen } from '@/components/ui/Screen';
import { Sticker, type StickerName } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import { BiometricSignIn } from '../components/BiometricSignIn';

const POINTS: { sticker: StickerName; title: string; body: string }[] = [
  { sticker: 'target', title: 'Personal to you', body: 'Your goals, budget, favourite foods and allergies shape every plan.' },
  { sticker: 'chat', title: 'An assistant that listens', body: 'Chat about what you like to eat and get practical, local meal ideas.' },
  { sticker: 'check', title: 'You stay in control', body: 'Review and approve every meal before a plan becomes active.' },
];

/** Where each food sits around the mascot: offsets from the centre of a 320 x 260 stage. */
const CROWD: { name: StickerName; x: number; y: number; size: number; tilt: number }[] = [
  { name: 'plantain', x: -112, y: -70, size: 84, tilt: -14 },
  { name: 'fish', x: 108, y: -72, size: 88, tilt: 10 },
  { name: 'rice', x: -112, y: 34, size: 92, tilt: -8 },
  { name: 'yam', x: 112, y: 36, size: 84, tilt: 12 },
  { name: 'egg', x: -52, y: 92, size: 68, tilt: 8 },
  { name: 'avocado', x: 52, y: 90, size: 70, tilt: -10 },
];
const STAGE = { width: 320, height: 260 };

function Crowd() {
  // Small phones get the same picture, drawn smaller, instead of a cropped one.
  const scale = Math.min(1, (useResponsive().width - 40) / STAGE.width);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: STAGE.width * scale, height: STAGE.height * scale, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}>
      {CROWD.map((c, i) => (
        <Pop order={i + 2} key={c.name} style={{ position: 'absolute', left: (STAGE.width / 2 + c.x - c.size / 2) * scale, top: (STAGE.height / 2 + c.y - c.size / 2) * scale }}>
          <Sticker name={c.name} size={c.size * scale} tilt={c.tilt} />
        </Pop>
      ))}
      <Pop>
        <Mascot size={168 * scale} />
      </Pop>
    </View>
  );
}

export function WelcomeScreen() {
  const { colors, spacing, radii } = useTheme();
  return (
    <Screen
      field="yolk"
      footer={
        <>
          <BiometricSignIn />
          <Button title="Create an account" onPress={() => router.push('/sign-up')} />
          <Button title="I already have an account" variant="ghost" onPress={() => router.push('/sign-in')} />
        </>
      }>
      <View style={{ gap: spacing.sm }}>
        <Text variant="h2" align="center">
          NutriQ
        </Text>
        <Crowd />
        <Appear order={2} style={{ gap: spacing.sm }}>
        <Text variant="display" align="center" accessibilityRole="header">
          Eat well, your way.
        </Text>
        <Text align="center">NutriQ is your personal nutrition assistant. It builds practical meal programmes around the foods you already enjoy.</Text>
        </Appear>
      </View>
      <View style={{ gap: spacing.md, marginTop: spacing.lg }}>
        {POINTS.map((p, i) => (
          <Appear order={i + 4} key={p.title} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radii.xl, backgroundColor: colors.surface }}>
            <Sticker name={p.sticker} size={64} tilt={-6} />
            <View style={{ flex: 1, gap: spacing.xxs }}>
              <Text variant="h2">{p.title}</Text>
              <Text>{p.body}</Text>
            </View>
          </Appear>
        ))}
      </View>
      <Text variant="caption" tone="secondary" align="center">
        NutriQ offers general nutrition guidance, not medical advice.
      </Text>
    </Screen>
  );
}
