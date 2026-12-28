import { Image, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

import { ICON_NOTE, SEASON_ICONS } from '../icons';
import { useSeasonCardViewModel } from '../viewmodels/useSeasonCardViewModel';

/** Offers the festive app icon on Home while a season is on, until the person takes it or says no. */
export function SeasonCard() {
  const { spacing, radii } = useTheme();
  const { state, actions } = useSeasonCardViewModel();
  const { season } = state;
  if (!season) return null;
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
      {state.failed ? <Text tone="error">The icon could not be changed. Please try again.</Text> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button title="Use this icon" size="sm" fullWidth={false} onPress={actions.accept} />
        <Button title="Not now" size="sm" variant="ghost" fullWidth={false} onPress={actions.dismiss} />
      </View>
    </Card>
  );
}
