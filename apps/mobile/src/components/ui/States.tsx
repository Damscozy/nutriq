import { useEffect } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { errorMessage } from '@/services/api/errors';
import { fieldFor, useTheme } from '@/theme';
import { Button } from './Button';
import { Pop } from './motion';
import { Sticker, type StickerName } from './Sticker';
import { Text } from './Text';

export function EmptyState({ title, message, actionLabel, onAction, sticker = 'plate' }: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  sticker?: StickerName;
}) {
  const { fields, spacing } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl }}>
      {/* The disc keeps white stickers visible on a white card. */}
      <View style={{ width: 144, height: 144, borderRadius: 72, alignItems: 'center', justifyContent: 'center', backgroundColor: fields[fieldFor(sticker)] }}>
        <Pop>
          <Sticker name={sticker} size={108} tilt={-6} />
        </Pop>
      </View>
      <Text variant="h2" align="center">
        {title}
      </Text>
      <Text tone="secondary" align="center">
        {message}
      </Text>
      {actionLabel && onAction ? <Button title={actionLabel} onPress={onAction} fullWidth={false} style={{ alignSelf: 'center', marginTop: spacing.sm }} /> : null}
    </View>
  );
}

/** Shows a safe, user-facing message for any error (never raw server errors) with a retry action. */
export function ErrorState({ error, onRetry, title = 'Something went wrong' }: { error: unknown; onRetry?: () => void; title?: string }) {
  const { spacing } = useTheme();
  return (
    <View accessibilityRole="alert" style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl }}>
      <Text variant="h2" align="center">
        {title}
      </Text>
      <Text tone="secondary" align="center">
        {errorMessage(error)}
      </Text>
      {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} fullWidth={false} /> : null}
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%', radius }: { height?: number; width?: DimensionValue; radius?: number }) {
  const { colors, radii } = useTheme();
  const opacity = useSharedValue(0.5);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ height, width, borderRadius: radius ?? radii.md, backgroundColor: colors.track }, style]}
    />
  );
}

export function CardSkeleton() {
  const { spacing } = useTheme();
  return (
    <View accessibilityLabel="Loading" style={{ gap: spacing.sm }}>
      <Skeleton height={20} width="60%" />
      <Skeleton height={14} />
      <Skeleton height={14} width="80%" />
    </View>
  );
}
