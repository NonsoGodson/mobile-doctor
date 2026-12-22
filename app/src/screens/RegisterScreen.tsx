import React, { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { Body, Button, ErrorText, H1, Input, Screen } from '../components/ui';
import { GetTheApp } from '../components/GetTheApp';
import { useAuth } from '../store/auth';
import { useTheme } from '../theme';

function Consent({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
    >
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.primary }} />
      <Text style={{ flex: 1, fontSize: 15, lineHeight: 22, color: t.text }}>{label}</Text>
    </Pressable>
  );
}

export default function RegisterScreen({ navigation }: any) {
  const register = useAuth((s) => s.register);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [health, setHealth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ready = email.length > 3 && password.length >= 10 && terms && privacy && health;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await register(email, password);
    } catch (e: any) {
      setError(e?.message ?? 'Could not create your account');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <H1>Create your account</H1>
      <Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
      <Input label="Password (10+ characters)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <View>
        <Consent label="I accept the Terms of Use" value={terms} onChange={setTerms} />
        <Consent label="I accept the Privacy Policy" value={privacy} onChange={setPrivacy} />
        <Consent label="I agree to Mobile Doctor storing my health data to show my trends and reports. I can export or delete it any time." value={health} onChange={setHealth} />
      </View>
      <ErrorText>{error}</ErrorText>
      <Button label="Create account" onPress={submit} loading={busy} disabled={!ready} />
      <Button label="I already have an account" variant="secondary" onPress={() => navigation.navigate('Login')} />
      <Body muted>Your consent choices are saved with the date and version you accepted.</Body>
      <GetTheApp />
    </Screen>
  );
}
