import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { ListRow, ListSection } from '@/components/ui/List';
import { usePreferencesStore } from '@/stores/preferences-store';
import { useTheme } from '@/theme';
import { biometricLabel, confirmBiometrics, enableBiometricSignIn } from '../../data/datasources/biometrics';
import { useSessionStore } from '../state/session-store';

const DELAYS = [
  { seconds: 0, label: 'Right away' },
  { seconds: 60, label: '1 minute' },
  { seconds: 300, label: '5 minutes' },
  { seconds: 900, label: '15 minutes' },
];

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
    <ListSection title="Security">
      <ListRow
        icon="lock"
        field="lilac"
        title={`Sign in with ${label ?? 'biometrics'}`}
        subtitle={label ? 'After you sign out, come back without your password.' : 'Set up a fingerprint or face in your phone settings first.'}
        disabled={!label && !on}
        toggle={{ value: on, onChange: (v) => void (v ? enableBiometricSignIn(user) : off({ biometricUserId: null, appLock: false })) }}
      />
      {on ? (
        <ListRow
          icon="phone"
          field="peach"
          title="Lock the app"
          subtitle="Ask again when you come back to NutriQ."
          toggle={{ value: appLock, onChange: (v) => (v ? setSecurity({ appLock: true }) : void off({ appLock: false })) }}>
          {appLock ? (
            <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
              {DELAYS.map((d) => (
                <Chip key={d.seconds} label={d.label} selected={lockAfterSeconds === d.seconds} onPress={() => setSecurity({ lockAfterSeconds: d.seconds })} />
              ))}
            </View>
          ) : null}
        </ListRow>
      ) : null}
      {user.has_password ? <ListRow icon="pencil" field="sky" title="Change password" onPress={() => router.push('/settings/change-password')} /> : null}
    </ListSection>
  );
}
