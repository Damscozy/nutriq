import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { usePreferencesStore } from '@/stores/preferences-store';
import { useTheme } from '@/theme';
import { biometricLabel, confirmBiometrics, enableBiometricSignIn } from '../services/biometrics';
import { useSessionStore } from '../stores/session-store';

const DELAYS = [
  { seconds: 0, label: 'Right away' },
  { seconds: 60, label: '1 minute' },
  { seconds: 300, label: '5 minutes' },
  { seconds: 900, label: '15 minutes' },
];

function Toggle({ title, body, value, disabled, onChange }: { title: string; body: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ flex: 1 }}>
        <Text>{title}</Text>
        <Text tone="secondary" variant="caption">
          {body}
        </Text>
      </View>
      <Switch accessibilityLabel={title} value={value} disabled={disabled} onValueChange={onChange} />
    </View>
  );
}

/** Profile > Security: biometric sign-in, app lock and password. */
export function SecurityCard() {
  const { spacing } = useTheme();
  const user = useSessionStore((s) => s.user);
  const { biometricUserId, appLock, lockAfterSeconds, setSecurity } = usePreferencesStore();
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    void biometricLabel().then(setLabel);
  }, []);
  if (!user) return null;
  const on = biometricUserId === user.id;

  // Turning protection off asks too: otherwise anyone holding the unlocked phone could remove it.
  const off = async (change: Parameters<typeof setSecurity>[0]) => {
    if (await confirmBiometrics('Change your security settings')) setSecurity(change);
  };
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">Security</Text>
      <Toggle
        title={`Sign in with ${label ?? 'biometrics'}`}
        body={label ? 'After you sign out, come back without your password.' : 'Set up a fingerprint or face in your phone settings first.'}
        value={on}
        disabled={!label && !on}
        onChange={(v) => void (v ? enableBiometricSignIn(user) : off({ biometricUserId: null, appLock: false }))}
      />
      {on ? <Toggle title="Lock the app" body="Ask again when you come back to NutriQ." value={appLock} onChange={(v) => (v ? setSecurity({ appLock: true }) : void off({ appLock: false }))} /> : null}
      {on && appLock ? (
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          {DELAYS.map((d) => (
            <Chip key={d.seconds} label={d.label} selected={lockAfterSeconds === d.seconds} onPress={() => setSecurity({ lockAfterSeconds: d.seconds })} />
          ))}
        </View>
      ) : null}
      {user.has_password ? <Button title="Change password" variant="secondary" onPress={() => router.push('/settings/change-password')} /> : null}
    </Card>
  );
}
