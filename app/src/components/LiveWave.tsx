import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme';

/** A rolling pulse trace. `values` is any recent signal; it is centred and scaled to fit. */
export function LiveWave({ values, width, height = 120, active }: { values: number[]; width: number; height?: number; active: boolean }) {
  const t = useTheme();
  let d = '';
  if (values.length > 2 && width > 0) {
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const span = hi - lo || 1;
    d = values
      .map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * width).toFixed(1)},${(height - 8 - ((v - lo) / span) * (height - 16)).toFixed(1)}`)
      .join(' ');
  }
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height, width: '100%' }}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {d ? <Path d={d} stroke={active ? t.primary : t.muted} strokeWidth={2.5} fill="none" strokeLinejoin="round" /> : null}
        </Svg>
      ) : null}
    </View>
  );
}
