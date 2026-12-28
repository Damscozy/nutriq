import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { SheetsHidden } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Mascot } from '@/components/ui/Mascot';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { usePreferencesStore } from '@/stores/preferences-store';
import { useTheme } from '@/theme';
import { confirmBiometrics, isAskingForBiometrics } from '../../data/datasources/biometrics';
import { useSessionStore } from '../state/session-store';

/** Above everything, including the native modal pages of iOS. */
function Cover({ children }: { children: ReactNode }) {
  const view = (
    <View accessibilityViewIsModal style={StyleSheet.absoluteFill}>
      {children}
    </View>
  );
  return Platform.OS === 'ios' ? <FullWindowOverlay>{view}</FullWindowOverlay> : view;
}

/**
 * Covers the app when it opens, and when it comes back after `lockAfterSeconds`, until the owner unlocks it.
 * Mount it once the preferences are loaded. The screens inside stay mounted, so nothing typed is lost.
 */
export function AppLock({ children }: { children: ReactNode }) {
  const user = useSessionStore((s) => s.user);
  const on = usePreferencesStore((s) => s.appLock && !!user && s.biometricUserId === user.id);
  const [locked, setLocked] = useState(on);
  const leftAt = useRef<number | null>(null);

  useEffect(() => {
    if (!on) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' && !isAskingForBiometrics()) leftAt.current = Date.now();
      if (s === 'active' && leftAt.current !== null) {
        if (Date.now() - leftAt.current >= usePreferencesStore.getState().lockAfterSeconds * 1000) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => sub.remove();
  }, [on]);

  const covered = on && locked;
  return (
    <>
      {/* On Android a screen reader would otherwise still read what is under the cover. */}
      <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        <SheetsHidden value={covered}>{children}</SheetsHidden>
      </View>
      {covered ? (
        <Cover>
          <LockScreen onUnlock={() => setLocked(false)} />
        </Cover>
      ) : null}
    </>
  );
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { spacing } = useTheme();
  const name = useSessionStore((s) => s.user?.first_name);
  const signOut = useSessionStore((s) => s.signOut);

  const unlock = useCallback(async () => {
    if (await confirmBiometrics('Unlock NutriQ')) onUnlock();
  }, [onUnlock]);

  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void unlock();
  }, [unlock]);

  return (
    <Screen
      field="yolk"
      footer={
        <>
          <Button title="Unlock" onPress={() => void unlock()} />
          <Button title="Sign out" variant="ghost" onPress={() => void signOut().then(onUnlock)} />
        </>
      }>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingVertical: spacing.xxl }}>
        <Mascot size={168} mood="peek" />
        <Text variant="h1" align="center" accessibilityRole="header">
          {name ? `Welcome back, ${name}` : 'Welcome back'}
        </Text>
        <Text align="center">NutriQ is locked. Unlock it to see your meals.</Text>
      </View>
    </Screen>
  );
}
