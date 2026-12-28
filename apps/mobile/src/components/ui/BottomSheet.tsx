import { createContext, use, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sizes, useTheme } from '@/theme';
import { useEntrance } from './motion';
import { Text } from './Text';

/** True while the app is locked. A sheet is a window of its own, so on Android it would sit on top of the lock screen. */
export const SheetsHidden = createContext(false);

const SLIDE = { from: { transform: [{ translateY: 320 }] }, to: { transform: [{ translateY: 0 }] } };

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Beside the title, such as "Clear". */
  action?: ReactNode;
  /** Rodo or a sticker, standing on the sheet's top edge. */
  stands?: ReactNode;
  /** The main button. It stays in reach while the rest scrolls. */
  footer?: ReactNode;
  children: ReactNode;
}

/** The app's bottom sheet. It closes by a tap outside, a swipe down on its top, the back button, or its own buttons. */
export function BottomSheet({ visible, ...rest }: BottomSheetProps) {
  const hidden = use(SheetsHidden);
  return (
    <Modal visible={visible && !hidden} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={rest.onClose}>
      {/* A modal is a separate window, so gestures need their own root. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Sheet {...rest} />
      </GestureHandlerRootView>
    </Modal>
  );
}

function Sheet({ onClose, title, action, stands, footer, children }: Omit<BottomSheetProps, 'visible'>) {
  const { colors, radii, spacing } = useTheme();
  const enter = useEntrance();
  // Read from the page: Android reports no insets inside the modal's own window.
  const { bottom } = useSafeAreaInsets();
  const y = useSharedValue(0);
  const drag = usePanGesture({
    runOnJS: true,
    onUpdate: (e) => y.set(Math.max(0, e.translationY)),
    onDeactivate: (e) => {
      if (e.translationY > 90 || e.velocityY > 900) onClose();
      else y.set(withTiming(0, { duration: 180 }));
    },
  });
  const dragged = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
      <Animated.View accessibilityViewIsModal style={[{ maxHeight: '88%', width: '100%', maxWidth: sizes.maxContentWidth, alignSelf: 'center' }, enter(SLIDE, 280)]}>
        <Animated.View style={[{ flexShrink: 1 }, dragged]}>
        {stands ? (
          // Its feet are behind the sheet.
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ alignSelf: 'center', marginBottom: -9 }}>
            {stands}
          </View>
        ) : null}
        <View style={{ flexShrink: 1, backgroundColor: colors.surface, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl }}>
          <GestureDetector gesture={drag}>
            <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.md }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, alignSelf: 'center', backgroundColor: colors.border }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <Text variant="h2" accessibilityRole="header" style={{ flex: 1 }}>
                  {title}
                </Text>
                {action}
              </View>
            </View>
          </GestureDetector>
          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.lg + (footer ? 0 : bottom), gap: spacing.md }}>
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.lg + bottom, gap: spacing.sm }}>{footer}</View> : null}
        </View>
        </Animated.View>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}
