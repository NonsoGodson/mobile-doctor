import React, { useCallback, useEffect, useState } from 'react';
import { Body, Button, ErrorText, H1, Screen } from '../components/ui';
import { useAuth } from '../store/auth';

export default function LockScreen() {
  const { unlock, logout } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tryUnlock = useCallback(async () => {
    setBusy(true);
    setError(null);
    const ok = await unlock();
    setBusy(false);
    if (!ok) setError('Could not unlock. Try again, or sign in with your password.');
  }, [unlock]);

  useEffect(() => {
    tryUnlock();
  }, [tryUnlock]);

  return (
    <Screen>
      <H1>Mobile Doctor is locked</H1>
      <Body muted>Use your fingerprint, face or device passcode to open your health data.</Body>
      <ErrorText>{error}</ErrorText>
      <Button label="Unlock" onPress={tryUnlock} loading={busy} />
      <Button label="Sign in with password instead" variant="secondary" onPress={logout} />
    </Screen>
  );
}
