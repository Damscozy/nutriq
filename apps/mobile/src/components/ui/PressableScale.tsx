import { useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { useReduceMotion } from '@/hooks/useReduceMotion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that dips under the finger and springs back. With reduced motion on, it dims instead. */
export function PressableScale({ style, onPressIn, onPressOut, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const reduceMotion = useReduceMotion();
  const [press] = useState(() => new Animated.Value(0));
  const to = (toValue: number) => Animated.spring(press, { toValue, speed: 40, bounciness: toValue ? 0 : 12, useNativeDriver: Platform.OS !== 'web' }).start();
  // Dim from the caller's own opacity, so disabled and skipped items keep their look.
  const own = StyleSheet.flatten(style)?.opacity;
  const opacity = typeof own === 'number' ? own : 1;
  const feedback = reduceMotion
    ? { opacity: press.interpolate({ inputRange: [0, 1], outputRange: [opacity, opacity * 0.8], extrapolate: 'clamp' }) }
    : { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.965] }) }] };
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        to(1);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(0);
        onPressOut?.(e);
      }}
      style={[style, feedback]}
    />
  );
}
