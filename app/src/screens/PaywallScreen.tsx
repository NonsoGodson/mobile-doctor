import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Body, Button, Card, ErrorText, H1, Screen } from '../components/ui';
import { describeSubscription, renewalDisclosure } from '../billing/gating';
import { purchases } from '../billing/purchases';
import { useBilling } from '../billing/store';
import type { PurchaseOption } from '../billing/types';
import { PRIVACY_URL, TERMS_URL } from '../config';
import { useTheme } from '../theme';

const PREMIUM = [
  'No ads',
  'Doctor report: a PDF of your readings to share',
  'Weekly insights that compare this week with last',
  'Medicine reminders with no limit',
  'Charts for 30 and 90 days, not just 7',
  'Apple Health and Health Connect sync',
  'Save every camera heart check, plus heart rate variability',
];
const FREE = [
  'Add and view readings, with status and 7-day charts',
  'Urgent alerts and the emergency button',
  '3 saved camera heart checks every 30 days, and more by watching a video',
  'Breathing rate, guided breathing and 2 medicine reminders',
  'Blood pressure and blood sugar logging with time-of-day tags',
  'Export or delete your data, any time',
];

export default function PaywallScreen() {
  const t = useTheme();
  const status = useBilling((s) => s.status);
  const [options, setOptions] = useState<PurchaseOption[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const web = Platform.OS === 'web';

  useFocusEffect(
    useCallback(() => {
      useBilling.getState().load(true);
    }, []),
  );

  useEffect(() => {
    let alive = true;
    purchases
      .options()
      .then((o) => alive && setOptions(o))
      .catch((e) => {
        if (!alive) return;
        setOptions([]);
        setError(e?.message ?? 'Plans could not be loaded.');
      });
    return () => {
      alive = false;
    };
  }, []);

  async function buy(id: string) {
    setBusy(id);
    setError(null);
    setInfo(null);
    try {
      if ((await purchases.buy(id)) === 'purchased') {
        setInfo('Thank you. Unlocking Premium...');
        const ok = await useBilling.getState().waitForPremium();
        setInfo(ok ? 'Premium is on. Enjoy!' : 'Your payment went through. It can take a minute to show. Close and reopen this screen shortly.');
      }
    } catch (e: any) {
      setError(e?.message ?? 'The purchase could not be completed.');
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    setBusy('restore');
    setError(null);
    try {
      await purchases.restore();
      await useBilling.getState().load(true);
      setInfo('Checked for earlier purchases.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not restore purchases.');
    } finally {
      setBusy(null);
    }
  }

  async function manage() {
    setError(null);
    try {
      await purchases.manage();
      await useBilling.getState().load(true);
    } catch (e: any) {
      setError(e?.message ?? 'Could not open subscription settings.');
    }
  }

  const premium = status?.tier === 'premium';

  return (
    <Screen>
      <H1>{premium ? 'Your Premium' : 'Mobile Doctor Premium'}</H1>

      {status ? <Body>{describeSubscription(status, (iso) => new Date(iso).toLocaleDateString())}</Body> : null}

      {premium ? (
        <Button label="Manage subscription" variant="secondary" onPress={manage} />
      ) : (
        <>
          <Card>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>Premium adds</Text>
            {PREMIUM.map((p) => <Body key={p}>{'\u2713  '}{p}</Body>)}
          </Card>

          {options === null ? <Body muted>Loading plans...</Body> : null}
          {options && options.length === 0 && !error ? (
            <Body muted>Plans are not available right now. Please try again later.</Body>
          ) : null}
          {options?.map((o) => (
            <Button
              key={o.id}
              label={`${o.title}: ${o.price}${o.period ? ' per ' + o.period : ''}${o.best ? '  (best value)' : ''}`}
              onPress={() => buy(o.id)}
              loading={busy === o.id}
              disabled={busy !== null}
            />
          ))}
          {purchases.canRestore ? <Button label="Restore purchases" variant="secondary" onPress={restore} loading={busy === 'restore'} disabled={busy !== null} /> : null}
          <Body muted>{renewalDisclosure(web)}</Body>
        </>
      )}

      <ErrorText>{error}</ErrorText>
      {info ? <Body>{info}</Body> : null}

      <Card>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>Always free</Text>
        {FREE.map((p) => <Body key={p}>{'\u2713  '}{p}</Body>)}
        <Body muted>We never put safety information, or your right to your own data, behind a payment.</Body>
      </Card>

      {TERMS_URL || PRIVACY_URL ? (
        <>
          {TERMS_URL ? <Button label="Terms of Use" variant="secondary" onPress={() => Linking.openURL(TERMS_URL)} /> : null}
          {PRIVACY_URL ? <Button label="Privacy Policy" variant="secondary" onPress={() => Linking.openURL(PRIVACY_URL)} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
