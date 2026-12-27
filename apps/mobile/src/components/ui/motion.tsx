/** The app's entrances and style transitions, so everything moves at the same pace. All of it respects "reduce motion". */
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, FadeInDown, FadeInLeft, FadeInRight, ZoomIn } from 'react-native-reanimated';

import { useReduceMotion } from '@/hooks/useReduceMotion';

const ENTER = { below: FadeInDown, left: FadeInLeft, right: FadeInRight };
export type AppearFrom = keyof typeof ENTER;

interface Props {
  children: ReactNode;
  /** Position in a group: later items follow a moment behind. */
  order?: number;
  style?: StyleProp<ViewStyle>;
}

/** Fades and slides content into place when it mounts. Change its `key` to play it again. */
export function Appear({ children, order = 0, from = 'below', style }: Props & { from?: AppearFrom }) {
  return (
    <Animated.View style={style} entering={ENTER[from].duration(320).delay(order * 60).easing(Easing.out(Easing.cubic))}>
      {children}
    </Animated.View>
  );
}

/** Springs a picture into place when it mounts. */
export function Pop({ children, order = 0, style }: Props) {
  return (
    <Animated.View style={style} entering={ZoomIn.springify(420).dampingRatio(0.65).delay(order * 60)}>
      {children}
    </Animated.View>
  );
}

/** Style for an Animated.View whose given properties should ease to their new value. */
export function useGlide(...transitionProperty: ('width' | 'opacity' | 'backgroundColor')[]) {
  // Unlike entrances, Reanimated's style transitions do not check this setting themselves.
  const reduceMotion = useReduceMotion();
  return { transitionProperty, transitionDuration: reduceMotion ? 0 : 280, transitionTimingFunction: 'ease-out' as const };
}
