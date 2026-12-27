import { Stack } from 'expo-router';
import { useState } from 'react';
import { Image, type ImageSourcePropType, View } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useAppIcon, useSeason } from '@/features/seasons/hooks';
import { EVERYDAY_ICON, ICON_NOTE, SEASON_ICONS } from '@/features/seasons/icons';
import { useTheme } from '@/theme';

export default function AppIconScreen() {
  const { colors, radii, spacing } = useTheme();
  const season = useSeason();
  const { supported, icon, setIcon } = useAppIcon();
  const [failed, setFailed] = useState(false);
  const options: { name: string; icon: string | null; image: ImageSourcePropType | undefined }[] = [
    { name: 'Everyday', icon: null, image: EVERYDAY_ICON },
    ...(season && supported ? [{ name: season.name, icon: season.icon, image: SEASON_ICONS[season.id] }] : []),
  ];
  const choose = (next: string | null) => {
    setFailed(false);
    if (next !== icon) void setIcon(next).catch(() => setFailed(true));
  };
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'App icon' }} />
      <Text tone="secondary">
        {season ? `A festive icon stays until the season ends, then the everyday one comes back.${ICON_NOTE}` : 'Festive icons appear here during holidays.'}
      </Text>
      {options.map((o) => (
        <PressableScale
          key={o.name}
          accessibilityRole="radio"
          accessibilityState={{ selected: o.icon === icon }}
          accessibilityLabel={`${o.name} icon`}
          onPress={() => choose(o.icon)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.lg,
            padding: spacing.lg,
            borderRadius: radii.xl,
            borderWidth: 2.5,
            borderColor: o.icon === icon ? colors.primary : 'transparent',
            backgroundColor: colors.surface,
          }}>
          <Image source={o.image} style={{ width: 72, height: 72, borderRadius: radii.lg }} accessible={false} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{o.name}</Text>
            {o.icon === icon ? <Text tone="secondary">In use</Text> : null}
          </View>
        </PressableScale>
      ))}
      {failed ? <Text tone="error">The icon could not be changed. Please try again.</Text> : null}
    </Screen>
  );
}
