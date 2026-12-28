import Svg, { Path } from 'react-native-svg';

import { FIELD_ICONS, type FieldIconName } from './fieldIcons';

/** Says at a glance what an input is for. The label beside it says it in words, so screen readers skip it. */
export function FieldIcon({ name, color, size = 20 }: { name: FieldIconName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={FIELD_ICONS[name]} />
    </Svg>
  );
}
