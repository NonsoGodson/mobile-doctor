import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { vitalsApi } from '../api/vitals';
import { Body, Button, Card, Disclaimer, ErrorText, H1, Screen } from '../components/ui';
import { isPremiumRequired } from '../billing/gating';
import { useBilling } from '../billing/store';
import { weekLines, type Line } from '../insights/logic';
import { useTheme } from '../theme';
import { pickUnit, type VitalType } from '../vitals/types';
import { useUnits } from '../vitals/prefs';

const ITEMS: { type: VitalType; label: string; second?: boolean; small: number }[] = [
  { type: 'bp', label: 'Blood pressure', second: true, small: 3 },
  { type: 'glucose', label: 'Blood sugar', small: 0.4 },
  { type: 'heart_rate', label: 'Heart rate', small: 3 },
  { type: 'resp_rate', label: 'Breathing rate', small: 1.5 },
  { type: 'weight', label: 'Weight', small: 0.5 },
];

export default function InsightsScreen({ navigation }: any) {
  const t = useTheme();
  const tier = useBilling((s) => s.status?.tier);
  const units = useUnits((s) => s.units);
  const [blocks, setBlocks] = useState<{ label: string; lines: Line[] }[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    useBilling.getState().load();
    useUnits.getState().load();
  }, []);

  useEffect(() => {
    if (tier !== 'premium') return;
    let alive = true;
    Promise.all(ITEMS.map((i) => vitalsApi.trend(i.type, 30)))
      .then((all) => {
        if (!alive) return;
        const now = Date.now();
        setBlocks(
          all.map((tr, k) => {
            const it = ITEMS[k];
            const u = pickUnit(it.type, units[it.type]);
            const pts = tr.points.map((p) => ({
              measuredAt: p.measuredAt,
              value: it.second ? p.value : u.fromCanonical(p.value),
              value2: p.value2,
              level: p.level,
            }));
            return { label: it.label, lines: weekLines(it.label, u.unit, pts, now, { decimals: u.decimals, diffSmall: it.small, second: it.second }) };
          }),
        );
      })
      .catch((e) => alive && (isPremiumRequired(e) ? setError('Weekly insights are part of Premium.') : setError(e?.message ?? 'Could not load your insights')));
    return () => { alive = false; };
  }, [tier, units]);

  if (tier !== 'premium') {
    return (
      <Screen>
        <H1>Weekly insights</H1>
        <Card>
          <Body>See how this week compares with last week for your blood pressure, blood sugar, heart rate, breathing and weight, in plain words.</Body>
          <Button label="See Premium" onPress={() => navigation.navigate('Paywall')} />
        </Card>
      </Screen>
    );
  }
  const colour = (tone: Line['tone']) => (tone === 'good' ? t.ok : tone === 'care' ? t.doctor : t.text);
  return (
    <Screen>
      <H1>Weekly insights</H1>
      <ErrorText>{error}</ErrorText>
      {blocks === null && !error ? <Body muted>Loading...</Body> : null}
      {blocks?.map((b) => (
        <Card key={b.label}>
          {b.lines.map((l, i) => <Text key={i} style={{ color: colour(l.tone), fontSize: 15, lineHeight: 22 }}>{l.text}</Text>)}
        </Card>
      ))}
      <Body muted>These are comparisons of your own numbers, not a diagnosis. Talk to a doctor about anything that worries you.</Body>
      <Disclaimer />
    </Screen>
  );
}
