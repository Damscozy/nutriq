import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/** True when the person has asked their device for less movement. Reanimated knows the setting from launch, so the first frame is right; the listener follows later changes. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(useReducedMotion());
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (mounted) setReduce(!!v);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      mounted = false;
      sub?.remove();
    };
  }, []);
  return reduce;
}
