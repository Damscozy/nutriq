import { useState } from 'react';
import { Image, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { usePreferencesStore } from '@/stores/preferences-store';
import { useTheme } from '@/theme';
import { useAppIcon, useSeason } from '../useSeason';
import { ICON_NOTE, SEASON_ICONS } from '../icons';

/** Offers the festive app icon on Home while a season is on, until the person takes it or says no. */
export function SeasonCard() {
  const { spacing, radii } = useTheme();
  const season = useSeason();
  const { supported, icon, setIcon } = useAppIcon();
  const dismissed = usePreferencesStore((s) => s.seasonDismissed);
  const dismiss = usePreferencesStore((s) => s.dismissSeason);
  const [failed, setFailed] = useState(false);
  if (!supported || !season || icon === season.icon || dismissed === season.id) return null;
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Image source={SEASON_ICONS[season.id]} style={{ width: 64, height: 64, borderRadius: radii.lg }} accessible={false} />
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="bodyStrong" accessibilityRole="header">
            {season.name} icon
          </Text>
          <Text tone="secondary">Dress up NutriQ on your home screen. The usual icon comes back when the season ends.{ICON_NOTE}</Text>
        </View>
      </View>
      {failed ? <Text tone="error">The icon could not be changed. Please try again.</Text> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button title="Use this icon" size="sm" fullWidth={false} onPress={() => void setIcon(season.icon).catch(() => setFailed(true))} />
        <Button title="Not now" size="sm" variant="ghost" fullWidth={false} onPress={() => dismiss(season.id)} />
      </View>
    </Card>
  );
}
