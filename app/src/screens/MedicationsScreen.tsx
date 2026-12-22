import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { AdBanner } from '../ads/AdBanner';
import { Chip } from '../components/Chip';
import { confirmAction } from '../components/confirm';
import { Body, Button, Card, ErrorText, H1, Input, Screen } from '../components/ui';
import { FREE_MEDICATIONS } from '../billing/gating';
import { useBilling } from '../billing/store';
import { useAuth } from '../store/auth';
import { canAddMedication, checkMedication, nextDose, PRESET_TIMES, sortedTimes } from '../meds/logic';
import { ensureReminderPermission, remindersSupported, scheduleReminders } from '../meds/reminders';
import { useMeds } from '../meds/store';

export default function MedicationsScreen({ navigation }: any) {
  const userId = useAuth((s) => s.user?.id)!;
  const tier = useBilling((s) => s.status?.tier);
  const limit = tier === 'premium' ? null : FREE_MEDICATIONS;
  const { meds, loaded, load, add, remove, syncReminders } = useMeds();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [times, setTimes] = useState<string[]>(['08:00']);
  const [custom, setCustom] = useState('');
  const [showName, setShowName] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    useBilling.getState().load();
    load(userId).then(() => useMeds.getState().syncReminders(useBilling.getState().status?.tier === 'premium' ? null : FREE_MEDICATIONS).catch(() => {}));
  }, [load, userId]);

  const toggle = (tm: string) => setTimes((cur) => (cur.includes(tm) ? cur.filter((x) => x !== tm) : [...cur, tm]));
  const addCustom = () => {
    const [n] = sortedTimes([custom]);
    if (!n) return setError('Type a time like 07:30 (24-hour).');
    setTimes((c) => (c.includes(n) ? c : [...c, n]));
    setCustom('');
    setError(null);
  };

  async function save() {
    const problem = checkMedication({ name, dose, times });
    if (problem) return setError(problem);
    setError(null);
    try {
      const med = await add({ name, dose, times, showNameInReminder: showName });
      if (remindersSupported && (await ensureReminderPermission())) await scheduleReminders(med);
      else if (remindersSupported) setNote('Reminders are off because notifications are not allowed. You can turn them on in your phone settings.');
      setAdding(false);
      setName(''); setDose(''); setTimes(['08:00']); setShowName(false);
    } catch (e: any) {
      setError(e?.message ?? 'Could not save this medicine');
    }
  }

  async function del(id: string, label: string) {
    if (await confirmAction('Remove medicine', `Stop reminders for ${label}?`, 'Remove')) await remove(id);
  }

  const canAdd = canAddMedication(meds.length, limit);
  return (
    <Screen>
      <H1>Medicine reminders</H1>
      <Body muted>
        Reminders ring on this phone. Your medicine list stays on this phone and is not sent to our servers.
        {Platform.OS === 'web' ? ' Reminders ring only in the phone app.' : ''}
      </Body>
      <ErrorText>{error}</ErrorText>
      {note ? <Body muted>{note}</Body> : null}

      {loaded && meds.length === 0 && !adding ? <Card><Body>No medicines yet.</Body></Card> : null}
      {meds.map((m, i) => {
        const silent = limit !== null && i >= limit;
        const next = nextDose(m.times, new Date());
        return (
          <Card key={m.id}>
            <Body>{m.name}{m.dose ? ` (${m.dose})` : ''}</Body>
            <Body muted>Daily at {m.times.join(', ')}</Body>
            {silent ? (
              <Body muted>Paused: the free plan keeps {FREE_MEDICATIONS} medicines active. Premium reminds you for all of them.</Body>
            ) : next ? (
              <Body muted>Next: {next.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</Body>
            ) : null}
            <Button label="Remove" variant="danger" onPress={() => del(m.id, m.name)} />
          </Card>
        );
      })}

      {adding ? (
        <Card>
          <Input label="Medicine name" value={name} onChangeText={setName} autoCapitalize="words" />
          <Input label="Dose (optional)" value={dose} onChangeText={setDose} placeholder="500 mg, 1 tablet" />
          <Body>Times each day</Body>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {PRESET_TIMES.map((p) => <Chip key={p.time} label={`${p.label} ${p.time}`} selected={times.includes(p.time)} onPress={() => toggle(p.time)} />)}
            {times.filter((x) => !PRESET_TIMES.some((p) => p.time === x)).map((x) => <Chip key={x} label={x} selected onPress={() => toggle(x)} />)}
          </View>
          <Input label="Another time (24-hour, like 07:30)" value={custom} onChangeText={setCustom} keyboardType="numbers-and-punctuation" />
          <Button label="Add this time" variant="secondary" onPress={addCustom} />
          <Chip label={showName ? 'Reminder shows the medicine name' : 'Reminder hides the medicine name (more private)'} selected={showName} onPress={() => setShowName((v) => !v)} />
          <Button label="Save medicine" onPress={save} />
          <Button label="Cancel" variant="secondary" onPress={() => setAdding(false)} />
        </Card>
      ) : canAdd ? (
        <Button label="Add a medicine" onPress={() => setAdding(true)} />
      ) : (
        <Card>
          <Body>The free plan has {FREE_MEDICATIONS} medicine reminders. Premium has no limit.</Body>
          <Button label="See Premium" onPress={() => navigation.navigate('Paywall')} />
        </Card>
      )}
      <Body muted>Reminders are a convenience. Follow your doctor or pharmacist's instructions, and do not change doses because of this app.</Body>
      <AdBanner hidden={adding} />
    </Screen>
  );
}
