import { Image, View } from 'react-native';

import { PageHead } from '@/components/ui/PageHead';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

import { ICON_NOTE } from '../icons';
import { useAppIconViewModel } from '../viewmodels/useAppIconViewModel';

export function AppIconScreen() {
  const { colors, radii, spacing } = useTheme();
  const { state, actions } = useAppIconViewModel();
  return (
    <Screen>
      <PageHead
        title="App icon"
        note={state.festive ? `A festive icon stays until the season ends, then the everyday one comes back.${ICON_NOTE}` : 'Festive icons appear here during holidays.'}
        field="yolk"
        sticker="phone"
      />
      {state.options.map((o) => (
        <PressableScale
          key={o.name}
          accessibilityRole="radio"
          accessibilityState={{ selected: o.selected }}
          accessibilityLabel={`${o.name} icon`}
          onPress={() => actions.choose(o.icon)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.lg,
            padding: spacing.lg,
            borderRadius: radii.xl,
            borderWidth: 2.5,
            borderColor: o.selected ? colors.primary : 'transparent',
            backgroundColor: colors.surface,
          }}>
          <Image source={o.image} style={{ width: 72, height: 72, borderRadius: radii.lg }} accessible={false} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{o.name}</Text>
            {o.selected ? <Text tone="secondary">In use</Text> : null}
          </View>
        </PressableScale>
      ))}
      {state.failed ? <Text tone="error">The icon could not be changed. Please try again.</Text> : null}
    </Screen>
  );
}
