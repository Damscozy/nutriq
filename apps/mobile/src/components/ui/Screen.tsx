import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme, type FieldName } from '@/theme';
import { contentFrame } from '@/utils/responsive';
import { Backdrop } from './motion';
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
  rays,
  top,
  stage,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
  /** Fills the page with a flat colour. For first-run screens; pages inside the app stay near white. */
  field?: FieldName;
  /** Wide rays behind the character, for the opening page. */
  rays?: boolean;
  /** For pages with steps: the current step. Changing it goes back to the top. */
  page?: number;
  /** Stays above the scrolling part: the back button and progress. */
  top?: ReactNode;
  /** What stands on the coloured part. The children and footer then sit on a white sheet that rises over it. */
  stage?: ReactNode;
}) {
  const { colors, fields, spacing, sizes, radii } = useTheme();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => scroller.current?.scrollTo({ y: 0, animated: false }), [page]);
  // On short windows (phone landscape, split screen) a pinned footer would eat most of the height, so it scrolls with
  // the content instead.
  const { height } = useWindowDimensions();
  const inlineFooter = scroll && !!footer && height < 500;
  // On tablets and the web, content is centred and capped so lines stay readable.
  const padding = { paddingHorizontal: spacing.xl, paddingVertical: spacing.lg, gap: spacing.lg, width: '100%' as const, maxWidth: sizes.maxContentWidth, alignSelf: 'center' as const };
  const inlineFooterView = inlineFooter ? <View style={{ gap: spacing.sm, paddingTop: spacing.sm }}>{footer}</View> : null;
  const body = scroll ? (
    <ScrollView
      ref={scroller}
      contentContainerStyle={stage ? { flexGrow: 1 } : [padding, { flexGrow: 1 }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      bounces={!stage}
      overScrollMode={stage ? 'never' : 'auto'}
      showsVerticalScrollIndicator={false}>
      {stage ? (
        <>
          <View style={[contentFrame, { paddingHorizontal: spacing.xl }]}>{stage}</View>
          <View style={{ flexGrow: 1, backgroundColor: colors.surface, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl }}>
            <View style={[padding, { flexGrow: 1, paddingTop: spacing.xxl }, contentStyle]}>
              {children}
              {inlineFooterView}
            </View>
          </View>
        </>
      ) : (
        <>
          {children}
          {inlineFooterView}
        </>
      )}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, padding, contentStyle]}>{children}</View>
  );
  const inner = (
    <>
      <OfflineBanner />
      {top ? <View style={[contentFrame, { paddingHorizontal: spacing.xl, paddingVertical: spacing.sm }]}>{top}</View> : null}
      {body}
      {footer && !inlineFooter ? (
        <View style={stage ? { backgroundColor: colors.surface } : null}>
          <View style={[contentFrame, { paddingHorizontal: spacing.xl, paddingBottom: spacing.md, paddingTop: spacing.sm, gap: spacing.sm }]}>{footer}</View>
        </View>
      ) : null}
    </>
  );
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: field ? fields[field] : colors.background }}>
      {field ? <Backdrop color={fields[field]} rays={rays} /> : null}
      {/* The sheet reaches the bottom edge, behind the home indicator. */}
      {stage ? <SafeAreaView edges={['bottom']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.surface }} /> : null}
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
