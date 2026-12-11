import { memo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { useTheme } from '@/theme';

export interface Point {
  x: number;
  y: number;
}

/** Minimal line chart (react-native-svg) with an optional dashed target line. */
export const LineChart = memo(function LineChart({
  points,
  target,
  color,
  height = 140,
  label,
}: {
  points: Point[];
  target?: number | null;
  color: string;
  height?: number;
  label: string;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const pad = 8;
  const ys = points.map((p) => p.y).concat(target != null ? [target] : []);
  const minY = Math.min(...ys) - 1;
  const maxY = Math.max(...ys) + 1;
  const minX = Math.min(...points.map((p) => p.x));
  const maxX = Math.max(...points.map((p) => p.x));
  const sx = (x: number) => (maxX === minX ? width / 2 : pad + ((x - minX) / (maxX - minX)) * (width - 2 * pad));
  const sy = (y: number) => pad + (1 - (y - minY) / (maxY - minY)) * (height - 2 * pad);
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessible accessibilityLabel={label}>
      {width > 0 && points.length > 0 ? (
        <Svg width={width} height={height}>
          {target != null ? (
            <Line x1={pad} x2={width - pad} y1={sy(target)} y2={sy(target)} stroke={colors.textSecondary} strokeDasharray="4 4" strokeWidth={1} />
          ) : null}
          {points.length > 1 ? (
            <Polyline points={points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ')} fill="none" stroke={color} strokeWidth={2.5} />
          ) : null}
          {points.map((p) => (
            <Circle key={p.x} cx={sx(p.x)} cy={sy(p.y)} r={3.5} fill={color} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
});
