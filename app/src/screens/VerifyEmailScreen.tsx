import React, { useState } from 'react';
import { Body, Button, ErrorText, H1, Input, Screen } from '../components/ui';
import { useAuth } from '../store/auth';

export default function VerifyEmailScreen({ navigation }: any) {
  const { user, verifyEmail, resendVerification } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await verifyEmail(code);
      navigation.goBack();
    } catch (e: any) {
      setError(e?.message ?? 'Could not verify your email');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    setInfo(null);
    try {
      await resendVerification();
      setInfo('A new code is on its way.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not send a new code');
    }
  }

  return (
    <Screen>
      <H1>Verify your email</H1>
      <Body muted>We sent a 6-digit code to {user?.email}. It works for 10 minutes.</Body>
      <Input label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoComplete="one-time-code" onSubmitEditing={submit} />
      <ErrorText>{error}</ErrorText>
      {info ? <Body muted>{info}</Body> : null}
      <Button label="Verify email" onPress={submit} loading={busy} disabled={code.length !== 6} />
      <Button label="Send a new code" variant="secondary" onPress={resend} />
    </Screen>
  );
}
