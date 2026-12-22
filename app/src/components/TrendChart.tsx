import React, { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../theme';

export interface ChartPoint { t: number; y: number; y2?: number | null }

interface Props {
  points: ChartPoint[];
  refs: number[]; // dashed reference lines (canonical units)
  days: number;
  format: (canonical: number) => string; // axis labels in the user's unit
  description: string; // read aloud by screen readers
}

const H = 210;
const PAD = { l: 48, r: 14, t: 14, b: 30 };

export function TrendChart({ points, refs, days, format, description }: Props) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const end = Date.now();
  const start = end - days * 86_400_000;

  const all = points.flatMap((p) => (p.y2 != null ? [p.y, p.y2] : [p.y])).concat(refs);
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (hi === lo) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1;
  lo -= pad; hi += pad;

  const inner = Math.max(w - PAD.l - PAD.r, 1);
  const X = (ts: number) => PAD.l + Math.min(Math.max((ts - start) / (end - start), 0), 1) * inner;
  const Y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const line = (key: 'y' | 'y2') =>
    points
      .filter((p) => (key === 'y' ? true : p.y2 != null))
      .map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y((key === 'y' ? p.y : p.y2) as number).toFixed(1)}`)
      .join(' ');

  const ticks = [0, 1, 2, 3].map((i) => lo + ((hi - lo) * i) / 3);
  const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const hasSecond = points.some((p) => p.y2 != null);
  const second = t.warn;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={description}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ width: '100%', height: H }}
    >
      {w > 0 ? (
        <Svg width={w} height={H}>
          {ticks.map((v, i) => (
            <React.Fragment key={i}>
              <Line x1={PAD.l} x2={w - PAD.r} y1={Y(v)} y2={Y(v)} stroke={t.border} strokeWidth={1} />
              <SvgText x={PAD.l - 6} y={Y(v) + 4} fontSize={11} fill={t.muted} textAnchor="end">{format(v)}</SvgText>
            </React.Fragment>
          ))}
          {refs.map((v, i) => (
            <Line key={`r${i}`} x1={PAD.l} x2={w - PAD.r} y1={Y(v)} y2={Y(v)} stroke={t.ok} strokeWidth={1.5} strokeDasharray="5 4" />
          ))}
          {points.length > 1 ? <Path d={line('y')} stroke={t.primary} strokeWidth={2.5} fill="none" /> : null}
          {hasSecond && points.filter((p) => p.y2 != null).length > 1 ? (
            <Path d={line('y2')} stroke={second} strokeWidth={2.5} fill="none" />
          ) : null}
          {points.map((p) => (
            <React.Fragment key={p.t}>
              <Circle cx={X(p.t)} cy={Y(p.y)} r={4} fill={t.primary} />
              {p.y2 != null ? <Circle cx={X(p.t)} cy={Y(p.y2)} r={4} fill={second} /> : null}
            </React.Fragment>
          ))}
          <SvgText x={PAD.l} y={H - 8} fontSize={11} fill={t.muted} textAnchor="start">{date(start)}</SvgText>
          <SvgText x={w - PAD.r} y={H - 8} fontSize={11} fill={t.muted} textAnchor="end">Today</SvgText>
        </Svg>
      ) : null}
    </View>
  );
}
