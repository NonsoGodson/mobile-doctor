import React from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, TextInputProps, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

export function Screen({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={s.screen}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.column}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function H1({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text accessibilityRole="header" style={[s.h1, { color: t.text }]}>{children}</Text>;
}

export function Body({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  const t = useTheme();
  return <Text style={[s.body, { color: muted ? t.muted : t.text }]}>{children}</Text>;
}

export function ErrorText({ children }: { children?: string | null }) {
  const t = useTheme();
  if (!children) return null;
  return <Text accessibilityLiveRegion="polite" style={[s.body, { color: t.danger }]}>{children}</Text>;
}

type ButtonProps = {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
};
export function Button({ label, onPress, loading, disabled, variant = 'primary' }: ButtonProps) {
  const t = useTheme();
  const bg = variant === 'primary' ? t.primary : 'transparent';
  const fg = variant === 'primary' ? t.onPrimary : variant === 'danger' ? t.danger : t.primary;
  const border = variant === 'primary' ? t.primary : variant === 'danger' ? t.danger : t.border;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        s.button, { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.buttonText, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Input({ label, ...props }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[s.label, { color: t.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.muted}
        autoCapitalize="none"
        style={[s.input, { color: t.text, backgroundColor: t.card, borderColor: t.border }]}
        {...props}
      />
    </View>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <View style={[s.card, { backgroundColor: t.card, borderColor: t.border }]}>{children}</View>;
}

export function Disclaimer() {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityRole="alert"
      style={[s.card, { backgroundColor: t.warnBg, borderColor: t.warn }]}
    >
      <Text style={[s.body, { color: t.text }]}>
        Mobile Doctor gives wellness information. It is not a medical device and does not diagnose
        conditions. It can't replace a doctor. If you feel seriously unwell, call your local emergency number.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flexGrow: 1, padding: 20, alignItems: 'center' },
  column: { width: '100%', maxWidth: 480, gap: 16 },
  h1: { fontSize: 28, fontWeight: '700', lineHeight: 34 },
  body: { fontSize: 16, lineHeight: 24 },
  label: { fontSize: 15, fontWeight: '600' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, fontSize: 16 },
  button: { minHeight: 52, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonText: { fontSize: 17, fontWeight: '600' },
  card: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 },
});
