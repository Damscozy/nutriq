import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { useAppUpdate } from './ota';

/** On Home once a new version has been downloaded. It never restarts the app by itself. */
export function UpdateCard() {
  const { fields, spacing } = useTheme();
  const { ready, restart } = useAppUpdate();
  if (!ready) return null;
  return (
    <Card style={{ gap: spacing.md, backgroundColor: fields.sky }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="h2" accessibilityRole="header">
            A new version is ready
          </Text>
          <Text>Restart NutriQ to use it. It takes a few seconds.</Text>
        </View>
        <Sticker name="phone" size={64} tilt={6} />
      </View>
      <Button title="Restart now" size="sm" fullWidth={false} onPress={() => void restart()} />
    </Card>
  );
}
