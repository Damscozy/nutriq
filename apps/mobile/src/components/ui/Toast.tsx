import { use, useEffect } from 'react';
import { AccessibilityInfo, Pressable, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { create } from 'zustand';

import { shadows, sizes, useTheme, type FieldName } from '@/theme';
import { SheetsHidden } from './BottomSheet';
import { DROP, useEntrance } from './motion';
import { Sticker, type StickerName } from './Sticker';
import { Text } from './Text';

interface Notice {
  title: string;
  message: string;
  icon: StickerName;
  field: FieldName;
  action: string;
  onAction: () => void;
}

const SHOWN_MS = 10_000;

const useNotice = create<{ notice: Notice | null }>(() => ({ notice: null }));

/** Drops a banner from the top of whatever screen is open. It leaves after ten seconds, so never put the only way to do something here. */
export const toast = (notice: Notice) => useNotice.setState({ notice });

/** Draws the banner for `toast`. Mounted once, in the root layout. It waits while the app is locked. */
export function ToastHost() {
  const notice = useNotice((s) => s.notice);
  const hidden = use(SheetsHidden);
  return notice && !hidden ? <Banner notice={notice} /> : null;
}

function Banner({ notice: n }: { notice: Notice }) {
  const { colors, fields, radii, spacing } = useTheme();
  const { top } = useSafeAreaInsets();
  const enter = useEntrance();
  // With very large text the words need the sticker's room.
  const roomy = useWindowDimensions().fontScale < 1.6;
  const close = () => useNotice.setState((s) => (s.notice === n ? { notice: null } : s));

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${n.title}. ${n.message}`);
    const timer = setTimeout(() => useNotice.setState((s) => (s.notice === n ? { notice: null } : s)), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [n]);

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: top + spacing.sm, left: spacing.md, right: spacing.md, alignItems: 'center' }}>
      <Animated.View
        accessibilityRole="alert"
        style={[
          {
            width: '100%',
            maxWidth: sizes.maxContentWidth,
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: spacing.sm + 2,
            paddingLeft: roomy ? spacing.sm + 2 : spacing.md,
            paddingRight: spacing.sm + 2,
            gap: spacing.sm + 2,
            borderRadius: roomy ? radii.full : radii.lg,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          },
          shadows.lg,
          enter(DROP, 320),
        ]}>
        {roomy ? (
          <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: fields[n.field] }}>
            <Sticker name={n.icon} size={22} />
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {n.title}
          </Text>
          <Text variant="caption" tone="secondary" numberOfLines={2}>
            {n.message}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={n.action}
          onPress={() => {
            close();
            n.onAction();
          }}
          style={({ pressed }) => ({
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs + 3,
            borderRadius: radii.full,
            backgroundColor: colors.primary,
            opacity: pressed ? 0.85 : 1,
          })}>
          <Text variant="caption" style={{ color: colors.onPrimary, fontWeight: '700' }}>
            {n.action}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={close}
          hitSlop={spacing.sm}
          style={({ pressed }) => ({
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceMuted,
            opacity: pressed ? 0.6 : 1,
          })}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth={2.5} strokeLinecap="round">
            <Path d="M6 6l12 12M18 6L6 18" />
          </Svg>
        </Pressable>
      </Animated.View>
    </View>
  );
}
