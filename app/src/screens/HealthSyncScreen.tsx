import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Text } from 'react-native';
import { confirmAction } from '../components/confirm';
import { Body, Button, Card, ErrorText, H1, Screen } from '../components/ui';
import { connect, disconnect, isSyncOn, lastSyncAt, syncAppName, syncAvailable, syncNow, type SyncSummary } from '../healthsync/sync';
import { useBilling } from '../billing/store';
import { useTheme } from '../theme';

export default function HealthSyncScreen({ navigation }: any) {
  const t = useTheme();
  const app = syncAppName();
  const [on, setOn] = useState(false);
  const [last, setLast] = useState<Date | null>(null);
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setOn(await isSyncOn());
    setLast(await lastSyncAt());
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!syncAvailable()) {
    return (
      <Screen>
        <H1>Health data</H1>
        <Card>
          <Body>Connecting Apple Health or Health Connect only works in the Mobile Doctor app on your phone.</Body>
        </Card>
      </Screen>
    );
  }

  const noDataTip =
    Platform.OS === 'ios'
      ? 'Nothing came through. Open the Settings app, then Health, then Data Access & Devices, then Mobile Doctor, and turn on the categories you want to share.'
      : 'Nothing came through. Open Health Connect, then App permissions, then Mobile Doctor, and allow the data you want to share.';

  function report(s: SyncSummary) {
    setSummary(s);
    setInfo(s.found === 0 ? noDataTip : `${s.created + s.updated} readings added or updated.`);
  }

  async function onConnect() {
    // Check before the system asks for health permissions, so nobody grants access and is then turned away.
    if (!useBilling.getState().status) await useBilling.getState().load(true);
    if (useBilling.getState().status?.tier !== 'premium') return navigation.navigate('Paywall');
    setBusy(true);
    setError(null);
    setInfo(null);
    const r = await connect();
    if (r.ok) report(r.summary);
    else setError(r.message);
    await refresh();
    setBusy(false);
  }

  async function onSync() {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      report(await syncNow());
    } catch (e: any) {
      setError(e?.message ?? 'Could not sync');
    }
    await refresh();
    setBusy(false);
  }

  async function onDisconnect(deleteImported: boolean) {
    if (deleteImported && !(await confirmAction('Delete imported readings?', `This removes every reading Mobile Doctor imported from ${app}. Your data in ${app} is not touched.`))) return;
    setBusy(true);
    setError(null);
    try {
      const deleted = await disconnect(deleteImported);
      setSummary(null);
      setInfo(deleteImported ? `Disconnected. ${deleted} imported readings deleted.` : 'Disconnected. Readings already imported were kept.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not disconnect');
    }
    await refresh();
    setBusy(false);
  }

  return (
    <Screen>
      <H1>{app}</H1>
      <Card>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>What we read</Text>
        <Body>Steps (a total for each day)</Body>
        <Body>Sleep (hours asleep each night)</Body>
        <Body>Resting heart rate</Body>
        <Body>Oxygen level (a daily middle value, so one glitch does not cause an alert)</Body>
        <Body>Weight</Body>
        <Body muted>
          Mobile Doctor only reads. It never writes to {app}. You choose what to allow in the permission screen, and you can
          change it later in your phone settings. Imported readings are stored encrypted, and you can delete them here at any time.
        </Body>
      </Card>

      <ErrorText>{error}</ErrorText>
      {info ? <Body>{info}</Body> : null}

      {!on ? (
        <Button label={`Connect ${app}`} onPress={onConnect} loading={busy} />
      ) : (
        <>
          <Card>
            <Body>Connected.</Body>
            <Body muted>
              {last ? `Last synced ${last.toLocaleString()}.` : 'Not synced yet.'} It syncs when you open the app, at most every 30 minutes.
            </Body>
            {summary ? <Body muted>Last run: {summary.created} new, {summary.updated} updated, {summary.skipped} skipped.</Body> : null}
          </Card>
          <Button label="Sync now" onPress={onSync} loading={busy} />
          <Button label="Disconnect, keep imported readings" variant="secondary" onPress={() => onDisconnect(false)} disabled={busy} />
          <Button label="Disconnect and delete imported readings" variant="danger" onPress={() => onDisconnect(true)} disabled={busy} />
          <Body muted>
            If you delete a single imported reading from your history while still connected, it can come back at the next sync.
            Disconnect to stop that.
          </Body>
        </>
      )}

      {Platform.OS === 'android' && error?.includes('not available') ? (
        <Button label="Get Health Connect" variant="secondary" onPress={() => Linking.openURL('market://details?id=com.google.android.apps.healthdata')} />
      ) : null}
    </Screen>
  );
}
