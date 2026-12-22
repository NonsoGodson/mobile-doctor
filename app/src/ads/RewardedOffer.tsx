import React, { useState } from 'react';
import { Body, Button, Card } from '../components/ui';
import { useBilling } from '../billing/store';
import { isWeb } from '../isWeb';
import { useAuth } from '../store/auth';
import { claimReward, type RewardKind } from './claim';
import { ADS_ENABLED } from './config';

const MESSAGES = {
  unavailable: 'No video is available right now. Please try again in a little while.',
  closed: 'The video was closed before the end, so nothing was unlocked. Watch it to the end to earn the reward.',
  pending: 'Thank you. Your reward is on its way and can take a minute to appear. Come back to this screen shortly.',
} as const;

/** "Watch a short video to unlock" for free accounts on phones. Shows nothing for Premium or on the web. */
export function RewardedOffer({ kind, title, button, onGranted }: { kind: RewardKind; title: string; button: string; onGranted: () => void }) {
  const tier = useBilling((s) => s.status?.tier);
  const userId = useAuth((s) => s.user?.id);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!ADS_ENABLED || isWeb || tier !== 'free' || !userId) return null;

  async function go() {
    setBusy(true);
    setNote(null);
    const r = await claimReward(userId!, kind);
    setBusy(false);
    if (r === 'granted') onGranted();
    else setNote(MESSAGES[r]);
  }
  return (
    <Card>
      <Body>{title}</Body>
      <Button label={button} variant="secondary" onPress={go} loading={busy} />
      {note ? <Body muted>{note}</Body> : null}
    </Card>
  );
}
