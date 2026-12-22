import React from 'react';
import { Pressable, Text } from 'react-native';
import { useTheme } from '../theme';

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5,
        alignItems: 'center', justifyContent: 'center',
        borderColor: selected ? t.primary : t.border,
        backgroundColor: selected ? t.primary : 'transparent',
      }}
    >
      <Text style={{ fontSize: 15, fontWeight: '600', color: selected ? t.onPrimary : t.text }}>{label}</Text>
    </Pressable>
  );
}
