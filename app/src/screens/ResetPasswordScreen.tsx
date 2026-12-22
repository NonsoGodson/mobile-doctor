import React, { useState } from 'react';
import { Body, Button, ErrorText, H1, Input, Screen } from '../components/ui';
import { useAuth } from '../store/auth';

export default function ResetPasswordScreen({ navigation, route }: any) {
  const { resetPassword, forgotPassword } = useAuth();
  const email: string = route.params?.email ?? '';
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await resetPassword(email, code, password);
      navigation.popToTop();
      navigation.navigate('Login');
    } catch (e: any) {
      setError(e?.message ?? 'Could not reset your password');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    setInfo(null);
    try {
      await forgotPassword(email);
      setInfo('If the email is registered, a new code is on its way.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not send a new code');
    }
  }

  return (
    <Screen>
      <H1>Enter your code</H1>
      <Body muted>We sent a 6-digit code to {email}. Check your spam folder if you don't see it.</Body>
      <Input label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoComplete="one-time-code" />
      <Input label="New password (10+ characters)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" onSubmitEditing={submit} />
      <ErrorText>{error}</ErrorText>
      {info ? <Body muted>{info}</Body> : null}
      <Button label="Save new password" onPress={submit} loading={busy} disabled={code.length !== 6 || password.length < 10} />
      <Button label="Send a new code" variant="secondary" onPress={resend} />
      <Body muted>Saving a new password signs you out on all your devices.</Body>
    </Screen>
  );
}
