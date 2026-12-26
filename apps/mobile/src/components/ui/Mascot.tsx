/**
 * Rodo, the scotch bonnet (ata rodo) that speaks for NutriQ. It blinks now and then, hops when something it cares
 * about changes, and laughs when tapped. Between those moments nothing runs. Decorative: words always carry the meaning.
 */
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Animated, Platform, Pressable } from 'react-native';
import Svg, { ClipPath, Defs, Path } from 'react-native-svg';

import { useReduceMotion } from '@/hooks/useReduceMotion';
import { stickerColors as k } from '@/theme';
import { PEPPER_PATH, StickerShapes } from './Sticker';

export type Mood = 'calm' | 'happy' | 'laugh' | 'asleep' | 'peek';

const MOUTHS: Record<Mood, string> = {
  calm: 'M43 63c4 4 10 4 14 0',
  happy: 'M41 61c3 9 15 9 18 0z',
  laugh: 'M39 60c1 15 21 15 22 0z',
  asleep: 'M47 65h6',
  peek: 'M46 65c3 2 5 2 8 0',
};
const OPEN = 'M38 52v1.5M62 52v1.5';
const SHUT = 'M33 53c2 3 8 3 10 0M57 53c2 3 8 3 10 0';
const SMILING = 'M33 54c2-4 8-4 10 0M57 54c2-4 8-4 10 0';

const native = Platform.OS !== 'web';

export const Mascot = memo(function Mascot({
  size = 96,
  mood = 'happy',
  reactTo,
}: {
  size?: number;
  mood?: Mood;
  /** When this value changes, Rodo hops. */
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

  useEffect(() => {
    if (lastReaction.current === reactTo) return;
    lastReaction.current = reactTo;
    jump();
  }, [jump, reactTo]);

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

  const tap = () => {
    jump();
    setLaughing(true);
    clearTimeout(laughTimer.current);
    laughTimer.current = setTimeout(() => setLaughing(false), 1100);
  };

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
      onPress={tap}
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
          <StickerShapes name="pepper" />
          <Path d="M10 72c20 14 60 14 82-6v34H10z" fill={k.tomatoDeep} clipPath={`url(#${clip})`} />
          <Path d={eyes} stroke={k.ink} strokeWidth={eyes === OPEN ? 7.5 : 4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Path d="M27 62h3M70 62h3" stroke={k.blush} strokeWidth={6} strokeLinecap="round" />
          <Path d={MOUTHS[face]} stroke={k.ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill={openMouth ? k.white : 'none'} />
        </Svg>
      </Animated.View>
    </Pressable>
  );
});
