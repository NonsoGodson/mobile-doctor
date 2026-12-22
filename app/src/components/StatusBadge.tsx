import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme';
import type { Level } from '../vitals/types';

// Colour is never the only signal: every level also has words and a symbol.
const LABEL: Record<Level, string> = {
  normal: '✓ Usual range',
  watch: '! Keep an eye on it',
  doctor: '▲ See a doctor',
  emergency: '■ Get urgent help',
  info: 'i For information',
};

export function StatusBadge({ level }: { level: Level }) {
  const t = useTheme();
  const look = {
    normal: { fg: t.ok, bg: 'transparent', border: t.ok },
    watch: { fg: t.warn, bg: t.warnBg, border: t.warn },
    doctor: { fg: t.doctor, bg: 'transparent', border: t.doctor },
    emergency: { fg: t.onDanger, bg: t.danger, border: t.danger },
    info: { fg: t.muted, bg: 'transparent', border: t.border },
  }[level];
  return (
    <View
      accessible
      accessibilityLabel={LABEL[level].slice(2)}
      style={{
        alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4,
        backgroundColor: look.bg, borderColor: look.border,
      }}
    >
      <Text style={{ color: look.fg, fontSize: 14, fontWeight: '700' }}>{LABEL[level]}</Text>
    </View>
  );
}
