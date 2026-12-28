import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Platform, View } from 'react-native';

import { useTheme } from '@/theme';
import { Button } from './Button';
import { RollingNumber } from './motion';
import { Text } from './Text';

const GAP = 10;
/** Moving to a neighbour is worth showing; a long way is not. */
const NEAR = 20;

/**
 * A number set by dragging a ruler under a fixed line, or with the − and + buttons. Until it is set, the
 * ruler rests on `start` and nothing is saved. It can be cleared again unless it is `required`.
 */
export function Dial({
  label,
  unit,
  value,
  start,
  min,
  max,
  step,
  onChange,
  format = String,
  hint,
  error,
  required,
}: {
  label: string;
  unit: string;
  value: number | null;
  /** Where an unset dial rests. */
  start: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number | null) => void;
  format?: (n: number) => string;
  hint?: string;
  error?: string;
  /** Always has a number, so there is nothing to clear. */
  required?: boolean;
}) {
  const { colors, radii, spacing } = useTheme();
  const [width, setWidth] = useState(0);
  const list = useRef<ComponentRef<typeof FlatList>>(null);
  const dragging = useRef(false);
  const count = Math.round((max - min) / step) + 1;
  const at = (i: number) => Math.round((min + i * step) * 10) / 10;
  const index = Math.min(count - 1, Math.max(0, Math.round(((value ?? start) - min) / step)));
  const ruler = useRef(index);
  const shown = at(index);
  const name = label.toLowerCase();

  // Follow changes that did not come from the ruler itself.
  useEffect(() => {
    if (ruler.current === index) return;
    const animated = Platform.OS !== 'web' && Math.abs(ruler.current - index) < NEAR;
    ruler.current = index;
    list.current?.scrollToOffset({ offset: index * GAP, animated });
  }, [index]);

  const moveTo = (i: number) => onChange(at(Math.min(count - 1, Math.max(0, i))));
  const bump = (d: number) => moveTo(value == null ? index : index + d);

  return (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.lg, borderRadius: radii.xl, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' }}>
      <Text variant="label" align="center">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg }}>
        <Button title="−" variant="secondary" size="sm" fullWidth={false} accessibilityLabel={`Decrease ${name}`} onPress={() => bump(-1)} />
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={value == null ? `${label} not set` : `${label} ${format(shown)} ${unit}`.trim()}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => bump(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, flexShrink: 1 }}>
          <View importantForAccessibility="no-hide-descendants">
            <RollingNumber value={shown} format={format} variant="display" maxFontSizeMultiplier={1} color={value == null ? colors.textSecondary : colors.text} />
          </View>
          {unit ? (
            <Text variant="bodyStrong" tone="secondary" maxFontSizeMultiplier={1.2}>
              {unit}
            </Text>
          ) : null}
        </View>
        <Button title="+" variant="secondary" size="sm" fullWidth={false} accessibilityLabel={`Increase ${name}`} onPress={() => bump(1)} />
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: 48, justifyContent: 'center' }}>
        {width > 0 ? (
          <FlatList
            key={width}
            ref={list}
            horizontal
            data={{ length: count } as ArrayLike<number>}
            keyExtractor={(_, i) => String(i)}
            getItemLayout={(_, i) => ({ length: GAP, offset: GAP * i, index: i })}
            initialScrollIndex={index}
            initialNumToRender={60}
            windowSize={9}
            snapToInterval={GAP}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: (width - GAP) / 2 }}
            scrollEventThrottle={16}
            onScrollBeginDrag={() => {
              dragging.current = true;
            }}
            onMomentumScrollEnd={() => {
              dragging.current = false;
            }}
            onScroll={(e) => {
              if (Platform.OS !== 'web' && !dragging.current) return;
              const i = Math.min(count - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / GAP)));
              if (i === ruler.current) return;
              ruler.current = i;
              void Haptics.selectionAsync().catch(() => undefined);
              onChange(at(i));
            }}
            renderItem={({ index: i }) => (
              <View style={{ width: GAP, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 2, borderRadius: 1, height: i % 10 === 0 ? 30 : i % 5 === 0 ? 22 : 14, backgroundColor: i % 5 === 0 ? colors.textSecondary : colors.border }} />
              </View>
            )}
          />
        ) : null}
        <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', width: 4, height: 44, borderRadius: 2, backgroundColor: colors.primary }} />
      </View>
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.xs, alignItems: 'center' }}>
        {value == null ? (
          // As tall as the Clear button that replaces it, so nothing jumps while the ruler moves.
          <Text variant="caption" tone="secondary" align="center" style={{ paddingVertical: 13 }}>
            Optional. Drag the ruler to set it.
          </Text>
        ) : (
          <>
            {hint ? (
              <Text variant="caption" tone="secondary" align="center">
                {hint}
              </Text>
            ) : null}
            {required ? null : (
              <Text variant="label" tone="primary" accessibilityRole="button" accessibilityLabel={`Clear ${name}`} onPress={() => onChange(null)} style={{ paddingVertical: spacing.md }}>
                Clear
              </Text>
            )}
          </>
        )}
        {error ? (
          <Text variant="caption" tone="error" align="center" accessibilityLiveRegion="polite" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
