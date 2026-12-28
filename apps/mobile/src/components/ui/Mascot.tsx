/**
 * Rodo, the scotch bonnet (ata rodo) that speaks for NutriQ. It blinks now and then, hops and laughs when something it
 * cares about changes or when tapped, and covers its eyes for a password. Between those moments nothing runs. Decorative: words always carry the meaning.
 */
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Animated, Platform, Pressable } from 'react-native';
import Reanimated from 'react-native-reanimated';
import Svg, { ClipPath, Defs, Path } from 'react-native-svg';

import { useReduceMotion } from '@/hooks/useReduceMotion';
import { stickerColors as k } from '@/theme';
import { useGlide } from './motion';
import { StickerShapes } from './Sticker';
import { mitt, MOUTHS, OPEN, PEPPER_PATH, SHUT, SMILING, STICKERS, UNDERSIDE, type Mood } from './stickerShapes';

export type { Mood };

const native = Platform.OS !== 'web';

/** A mitt that waits out of sight below and comes up over one eye. */
function Hand({ x, size, up }: { x: number; size: number; up: number }) {
  const glide = useGlide('transform', 'opacity');
  const { hand, fingers } = mitt(x);
  return (
    <Reanimated.View style={[glide, { position: 'absolute', opacity: up ? 1 : 0, transform: [{ translateY: size * 0.4 * (1 - up) }] }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d={hand} fill={k.coral} stroke={k.white} strokeWidth={3} />
        <Path d={fingers} stroke={k.white} strokeWidth={2} strokeLinecap="round" />
      </Svg>
    </Reanimated.View>
  );
}

export const Mascot = memo(function Mascot({
  size = 96,
  mood = 'happy',
  reactTo,
}: {
  size?: number;
  mood?: Mood;
  /** When this value changes, Rodo hops and laughs. */
  reactTo?: string | number;
}) {
  const reduceMotion = useReduceMotion();
  const clip = `rodo${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [hop] = useState(() => new Animated.Value(0));
  const [blink, setBlink] = useState(false);
  const [laughing, setLaughing] = useState(false);
  const laughTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastReaction = useRef(reactTo);
  const face = laughing ? 'laugh' : mood;

  const jump = useCallback(() => {
    if (reduceMotion) return;
    // One spring with a push: a second tap adds to the movement instead of restarting it.
    Animated.spring(hop, { toValue: 0, velocity: 9, stiffness: 210, damping: 11, mass: 1, useNativeDriver: native }).start();
  }, [hop, reduceMotion]);

  const cheer = useCallback(() => {
    jump();
    setLaughing(true);
    clearTimeout(laughTimer.current);
    laughTimer.current = setTimeout(() => setLaughing(false), 1100);
  }, [jump]);

  useEffect(() => {
    if (lastReaction.current === reactTo) return;
    lastReaction.current = reactTo;
    cheer();
  }, [cheer, reactTo]);

  // Blinks at uneven gaps; the timers are the only thing alive while Rodo rests.
  useEffect(() => {
    if (reduceMotion || (face !== 'calm' && face !== 'happy')) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(() => {
        setBlink(true);
        timer = setTimeout(() => {
          setBlink(false);
          wait();
        }, 130);
      }, 2200 + Math.random() * 3200);
    };
    wait();
    return () => {
      clearTimeout(timer);
      setBlink(false);
    };
  }, [face, reduceMotion]);

  useEffect(() => () => clearTimeout(laughTimer.current), []);

  const eyes = face === 'laugh' ? SMILING : blink || face === 'asleep' || face === 'peek' ? SHUT : OPEN;
  const openMouth = face === 'happy' || face === 'laugh';
  // Up is negative. Rodo stretches a little on the way up and squashes on landing, keeping its volume.
  const transform = [
    { translateY: hop.interpolate({ inputRange: [-1, 1], outputRange: [size * 0.22, -size * 0.22] }) },
    { scaleY: hop.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.88, 1, 1.1], extrapolate: 'clamp' }) },
    { scaleX: hop.interpolate({ inputRange: [-1, 0, 1], outputRange: [1.12, 1, 0.92], extrapolate: 'clamp' }) },
  ];
  return (
    <Pressable
      onPress={cheer}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      focusable={false}
      style={{ width: size, height: size, alignSelf: 'center' }}>
      <Animated.View style={{ transform }}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <ClipPath id={clip}>
              <Path d={PEPPER_PATH} />
            </ClipPath>
          </Defs>
          <StickerShapes shapes={STICKERS.pepper} />
          <Path d={UNDERSIDE} fill={k.tomatoDeep} clipPath={`url(#${clip})`} />
          <Path d={eyes} stroke={k.ink} strokeWidth={eyes === OPEN ? 7.5 : 4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Path d="M27 62h3M70 62h3" stroke={k.blush} strokeWidth={6} strokeLinecap="round" />
          <Path d={MOUTHS[face]} stroke={k.ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill={openMouth ? k.white : 'none'} />
        </Svg>
        <Hand x={38} size={size} up={face === 'peek' || face === 'sneak' ? 1 : 0} />
        <Hand x={62} size={size} up={face === 'peek' ? 1 : face === 'sneak' ? 0.55 : 0} />
      </Animated.View>
    </Pressable>
  );
});
