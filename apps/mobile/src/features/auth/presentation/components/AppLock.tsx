import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { SheetsHidden } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Mascot } from '@/components/ui/Mascot';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

import { useAppLockViewModel, useLockScreenViewModel } from '../viewmodels/useAppLockViewModel';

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
  const { state, actions } = useAppLockViewModel();
  const { covered } = state;
  return (
    <>
      {/* On Android a screen reader would otherwise still read what is under the cover. */}
      <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        <SheetsHidden value={covered}>{children}</SheetsHidden>
      </View>
      {covered ? (
        <Cover>
          <LockScreen onUnlock={actions.unlock} />
        </Cover>
      ) : null}
    </>
  );
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { spacing } = useTheme();
  const { state, actions } = useLockScreenViewModel(onUnlock);
  const { name } = state;
  return (
    <Screen
      field="yolk"
      footer={
        <>
          <Button title="Unlock" onPress={actions.unlock} />
          <Button title="Sign out" variant="ghost" onPress={actions.signOut} />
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
