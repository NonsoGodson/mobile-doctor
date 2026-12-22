import React, { useState } from 'react';
import { isPremiumRequired } from '../billing/gating';
import { Text, View } from 'react-native';
import { submitReading } from '../offline/submit';
import { useAuth } from '../store/auth';
import { AssessmentCard } from '../components/AssessmentCard';
import { Chip } from '../components/Chip';
import { Body, Button, ErrorText, H1, Input, Screen } from '../components/ui';
import { useUnits } from '../vitals/prefs';
import { META, TYPE_ORDER, Vital, VitalType, formatVital, pickUnit } from '../vitals/types';
import { useTheme } from '../theme';

const toNumber = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')));

export default function AddVitalScreen({ navigation, route }: any) {
  const t = useTheme();
  const { units, setUnit } = useUnits();
  const [type, setType] = useState<VitalType>(route.params?.type ?? 'bp');
  const [v1, setV1] = useState('');
  const [v2, setV2] = useState('');
  const [context, setContext] = useState<string | undefined>();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsPremium, setNeedsPremium] = useState(false);
  const [saved, setSaved] = useState<Vital | null>(null);
  const [queued, setQueued] = useState(false);
  const userId = useAuth((s) => s.user?.id);

  const meta = META[type];
  const unit = pickUnit(type, units[type]).unit;
  const isBp = type === 'bp';
  const ready = !isNaN(toNumber(v1)) && (!isBp || !isNaN(toNumber(v2)));

  function pickType(next: VitalType) {
    setType(next);
    setV1('');
    setV2('');
    setContext(undefined);
    setError(null);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = await submitReading(userId, {
        type,
        value: toNumber(v1),
        value2: isBp ? toNumber(v2) : undefined,
        unit,
        context,
        note: note.trim() || undefined,
      });
      if (r.queued) setQueued(true);
      else setSaved(r.item ?? null);
    } catch (e: any) {
      setNeedsPremium(isPremiumRequired(e));
      setError(e?.message ?? 'Could not save this reading');
    } finally {
      setBusy(false);
    }
  }

  if (queued) {
    return (
      <Screen>
        <H1>Saved on this device</H1>
        <Body>You are offline. This reading will upload by itself when you are back online. Until then it is stored only on this device.</Body>
        <Button label="Done" onPress={() => navigation.goBack()} />
        <Button label="Add another reading" variant="secondary" onPress={() => { setQueued(false); pickType(type); }} />
      </Screen>
    );
  }

  if (saved) {
    return (
      <Screen>
        <H1>Reading saved</H1>
        <Body>{META[saved.type].label}: {formatVital(saved, units[saved.type])}</Body>
        {saved.assessment ? <AssessmentCard assessment={saved.assessment} /> : <Body muted>Saved to your history.</Body>}
        <Button label="Done" onPress={() => navigation.goBack()} />
        <Button label="Add another reading" variant="secondary" onPress={() => { setSaved(null); pickType(type); }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <H1>Add a reading</H1>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TYPE_ORDER.map((k) => (
          <Chip key={k} label={META[k].label} selected={k === type} onPress={() => pickType(k)} />
        ))}
      </View>

      {meta.units.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Text style={{ color: t.text, fontSize: 15 }}>Unit</Text>
          {meta.units.map((u) => (
            <Chip key={u.unit} label={u.unit} selected={u.unit === unit} onPress={() => setUnit(type, u.unit)} />
          ))}
        </View>
      ) : null}

      {isBp ? (
        <>
          <Input label="Top number (systolic)" value={v1} onChangeText={setV1} keyboardType="number-pad" maxLength={3} />
          <Input label="Bottom number (diastolic)" value={v2} onChangeText={setV2} keyboardType="number-pad" maxLength={3} />
        </>
      ) : (
        <Input label={`${meta.label} (${unit})`} value={v1} onChangeText={setV1} keyboardType="decimal-pad" maxLength={6} />
      )}

      {meta.contexts ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>When was it taken? (optional)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {meta.contexts.map((c) => (
              <Chip
                key={c.value}
                label={c.label}
                selected={context === c.value}
                onPress={() => setContext(context === c.value ? undefined : c.value)}
              />
            ))}
          </View>
        </View>
      ) : null}

      <Input label="Note (optional)" value={note} onChangeText={setNote} maxLength={300} autoCapitalize="sentences" />
      <ErrorText>{error}</ErrorText>
      {needsPremium ? <Button label="See Premium" variant="secondary" onPress={() => navigation.navigate('Paywall')} /> : null}
      <Button label="Save reading" onPress={save} loading={busy} disabled={!ready} />
      <Body muted>Readings are saved with the current date and time.</Body>
    </Screen>
  );
}
