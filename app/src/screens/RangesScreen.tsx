import React, { useEffect, useState } from 'react';
import { settingsApi, type RangeLimit } from '../api/settings';
import { Body, Button, Card, ErrorText, H1, Input, Screen } from '../components/ui';
import { useSettings } from '../settings/store';

export default function RangesScreen() {
  const { data, load, set } = useSettings();
  const [values, setValues] = useState<Record<string, string>>({});
  const [number, setNumber] = useState('112');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load(true);
  }, [load]);

  useEffect(() => {
    if (!data) return;
    setValues(Object.fromEntries(Object.entries(data.ranges).map(([k, v]) => [k, String(v)])));
    setNumber(data.emergencyNumber);
  }, [data]);

  async function save(reset: boolean) {
    setError(null);
    setInfo(null);
    const ranges: Record<string, number> = {};
    if (!reset) {
      for (const [k, text] of Object.entries(values) as [string, string][]) {
        const n = Number(text.replace(',', '.'));
        if (text.trim() === '' || !Number.isFinite(n)) {
          return setError(`Enter a number for "${data?.limits[k]?.label ?? k}"`);
        }
        ranges[k] = n;
      }
    }
    setBusy(true);
    try {
      set(await settingsApi.save({ ranges, emergencyNumber: number.trim() || '112' }));
      setInfo(reset ? 'Ranges are back to the defaults.' : 'Saved.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not save your settings');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <H1>Healthy ranges</H1>
      <Card>
        <Body>
          These set what counts as the usual range for you. Change them only if a doctor told you to,
          for example an athlete with a low resting heart rate, or a lung condition with a lower oxygen target.
        </Body>
        <Body muted>
          Very high and very low limits stay fixed, except the urgent oxygen limit, which moves with your oxygen setting.
          Blood sugar is entered in mg/dL and temperature in °C.
        </Body>
      </Card>

      {data
        ? (Object.entries(data.limits) as [string, RangeLimit][]).map(([k, lim]) => (
            <React.Fragment key={k}>
              <Input
                label={`${lim.label} (${lim.unit})`}
                value={values[k] ?? ''}
                onChangeText={(v) => setValues((cur) => ({ ...cur, [k]: v }))}
                keyboardType="decimal-pad"
                maxLength={5}
              />
              <Body muted>Allowed: {lim.min} to {lim.max}. Default: {data.defaults[k]}.</Body>
            </React.Fragment>
          ))
        : <Body muted>Loading...</Body>}

      <Input
        label="Emergency number"
        value={number}
        onChangeText={(v) => setNumber(v.replace(/[^\d+]/g, '').slice(0, 16))}
        keyboardType="phone-pad"
      />
      <Body muted>Shown on the "Call emergency number" button. 112 works in Nigeria and many other countries. Use 911 in the US or 999 in the UK.</Body>

      <ErrorText>{error}</ErrorText>
      {info ? <Body muted>{info}</Body> : null}
      <Button label="Save" onPress={() => save(false)} loading={busy} disabled={!data} />
      <Button label="Reset ranges to defaults" variant="secondary" onPress={() => save(true)} disabled={!data || busy} />
    </Screen>
  );
}
