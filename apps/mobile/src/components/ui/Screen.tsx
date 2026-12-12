import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';
import { contentFrame } from '@/utils/responsive';
import { HeaderGlow } from './Decor';
import { OfflineBanner } from './OfflineBanner';

export function Screen({
  children,
  scroll = true,
  footer,
  edges = ['top', 'bottom'],
  contentStyle,
  keyboard = false,
  glow = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
  /** Soft teal wash behind the top of the screen (the app's header style). */
  glow?: boolean;
}) {
  const { colors, spacing, sizes } = useTheme();
  // On short windows (phone landscape, split screen) a pinned footer would eat most of the height, so it scrolls with
  // the content instead.
  const { height } = useWindowDimensions();
  const inlineFooter = scroll && !!footer && height < 500;
  // On tablets and the web, content is centred and capped so lines stay readable.
  const padding = { paddingHorizontal: spacing.xl, paddingVertical: spacing.lg, gap: spacing.lg, width: '100%' as const, maxWidth: sizes.maxContentWidth, alignSelf: 'center' as const };
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[padding, { flexGrow: 1 }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      {children}
      {inlineFooter ? <View style={{ gap: spacing.sm, paddingTop: spacing.sm }}>{footer}</View> : null}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, padding, contentStyle]}>{children}</View>
  );
  const inner = (
    <>
      <OfflineBanner />
      {body}
      {footer && !inlineFooter ? <View style={[contentFrame, { paddingHorizontal: spacing.xl, paddingBottom: spacing.md, paddingTop: spacing.sm, gap: spacing.sm }]}>{footer}</View> : null}
    </>
  );
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: colors.background }}>
      {glow ? <HeaderGlow variant="soft" height={320} /> : null}
      {keyboard ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {inner}
        </KeyboardAvoidingView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}
