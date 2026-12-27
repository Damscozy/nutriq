import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme, type FieldName } from '@/theme';
import { contentFrame } from '@/utils/responsive';
import { OfflineBanner } from './OfflineBanner';

export function Screen({
  children,
  scroll = true,
  footer,
  edges = ['top', 'bottom'],
  contentStyle,
  keyboard = false,
  field,
  page,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
  /** Fills the page with a flat colour. For first-run screens; pages inside the app stay near white. */
  field?: FieldName;
  /** For pages with steps: the current step. Changing it goes back to the top. */
  page?: number;
}) {
  const { colors, fields, spacing, sizes } = useTheme();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => scroller.current?.scrollTo({ y: 0, animated: false }), [page]);
  // On short windows (phone landscape, split screen) a pinned footer would eat most of the height, so it scrolls with
  // the content instead.
  const { height } = useWindowDimensions();
  const inlineFooter = scroll && !!footer && height < 500;
  // On tablets and the web, content is centred and capped so lines stay readable.
  const padding = { paddingHorizontal: spacing.xl, paddingVertical: spacing.lg, gap: spacing.lg, width: '100%' as const, maxWidth: sizes.maxContentWidth, alignSelf: 'center' as const };
  const body = scroll ? (
    <ScrollView
      ref={scroller}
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
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: field ? fields[field] : colors.background }}>
      {/* Android too: the app draws edge to edge, so the system no longer shrinks the page for the keyboard. */}
      {keyboard ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          {inner}
        </KeyboardAvoidingView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}
