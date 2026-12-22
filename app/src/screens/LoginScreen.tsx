import React, { useState } from 'react';
import { Button, ErrorText, H1, Input, Screen } from '../components/ui';
import { GetTheApp } from '../components/GetTheApp';
import { useAuth } from '../store/auth';

export default function LoginScreen({ navigation }: any) {
  const login = useAuth((s) => s.login);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (e: any) {
      setError(e?.message ?? 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <H1>Sign in</H1>
      <Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
      <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      <ErrorText>{error}</ErrorText>
      <Button label="Sign in" onPress={submit} loading={busy} disabled={!email || !password} />
      <Button label="Forgot password?" variant="secondary" onPress={() => navigation.navigate('ForgotPassword', { email })} />
      <Button label="Create an account" variant="secondary" onPress={() => navigation.navigate('Register')} />
      <GetTheApp />
    </Screen>
  );
}
