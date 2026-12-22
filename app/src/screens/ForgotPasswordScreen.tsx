import React, { useState } from 'react';
import { Body, Button, ErrorText, H1, Input, Screen } from '../components/ui';
import { useAuth } from '../store/auth';

export default function ForgotPasswordScreen({ navigation, route }: any) {
  const forgotPassword = useAuth((s) => s.forgotPassword);
  const [email, setEmail] = useState<string>(route.params?.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await forgotPassword(email.trim());
      navigation.navigate('ResetPassword', { email: email.trim() });
    } catch (e: any) {
      setError(e?.message ?? 'Could not send the code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <H1>Forgot your password?</H1>
      <Body muted>Enter your email and we'll send a 6-digit code that works for 10 minutes.</Body>
      <Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" onSubmitEditing={submit} />
      <ErrorText>{error}</ErrorText>
      <Button label="Send code" onPress={submit} loading={busy} disabled={email.length < 4} />
    </Screen>
  );
}
