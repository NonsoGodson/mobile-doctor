import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { vitalsApi } from '../api/vitals';
import { AssessmentCard } from '../components/AssessmentCard';
import { Chip } from '../components/Chip';
import { TrendChart } from '../components/TrendChart';
import { Body, Button, Card, ErrorText, H1, Screen } from '../components/ui';
import { hasTrendPass, isPremiumRequired, trendLocked } from '../billing/gating';
import { AdBanner } from '../ads/AdBanner';
import { RewardedOffer } from '../ads/RewardedOffer';
import { useBilling } from '../billing/store';
import { useTheme } from '../theme';
import { useUnits } from '../vitals/prefs';
import { META, Trend, VitalType, pickUnit } from '../vitals/types';

const RANGES = [7, 30, 90];

export default function TrendScreen({ navigation, route }: any) {
  const type: VitalType = route.params.type;
  const t = useTheme();
  const units = useUnits((s) => s.units);
  const loadUnits = useUnits((s) => s.load);
  const tier = useBilling((s) => s.status?.tier);
  const pass = useBilling((s) => hasTrendPass(s.status));
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Trend | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    useBilling.getState().load();
  }, []);
  useEffect(() => {
    if (trendLocked(tier, days, pass)) setDays(7); // free accounts see 7 days, unless a watched video unlocked a day
  }, [tier, days, pass]);

  useEffect(() => {
    navigation.setOptions({ title: META[type].label });
  }, [navigation, type]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadUnits();
      setLoading(true);
      vitalsApi
        .trend(type, days)
        .then((r) => alive && (setData(r), setError(null)))
        .catch((e) => {
          if (!alive) return;
          if (isPremiumRequired(e)) setDays(7);
          setError(e?.message ?? 'Could not load your chart');
        })
        .finally(() => alive && setLoading(false));
      return () => {
        alive = false;
      };
    }, [type, days, loadUnits]),
  );

  const u = pickUnit(type, units[type]);
  const fmt = (v: number | null) => (v == null ? '-' : u.fromCanonical(v).toFixed(u.decimals));
  const isBp = type === 'bp';
  const s = data?.summary;
  const label = META[type].label;

  const description = s?.count
    ? `${label} over the last ${days} days. ${s.count} readings. ` +
      (isBp
        ? `Top number: lowest ${fmt(s.min)}, highest ${fmt(s.max)}, average ${fmt(s.avg)}. Bottom number: lowest ${fmt(s.second?.min ?? null)}, highest ${fmt(s.second?.max ?? null)}, average ${fmt(s.second?.avg ?? null)}.`
        : `Lowest ${fmt(s.min)}, highest ${fmt(s.max)}, average ${fmt(s.avg)} ${u.unit}.`)
    : `${label}: no readings in the last ${days} days.`;

  const latest = data?.latest;
  const fresh = latest ? Date.now() - Date.parse(latest.measuredAt) < 86_400_000 : false;

  return (
    <Screen>
      <H1>{label}</H1>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {RANGES.map((d) => (
          <Chip
            key={d}
            label={trendLocked(tier, d, pass) ? `${d} days (Premium)` : `${d} days`}
            selected={d === days}
            onPress={() => (trendLocked(tier, d, pass) ? navigation.navigate('Paywall') : setDays(d))}
          />
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      {tier === 'free' && !pass ? (
        <RewardedOffer kind="trend_day" title="Want to see the last 30 and 90 days? Watch a short video to unlock them for 24 hours." button="Watch a video to unlock" onGranted={() => setDays(30)} />
      ) : null}

      {data && s && s.count > 0 ? (
        <>
          <Card>
            <TrendChart
              points={data.points.map((p) => ({ t: Date.parse(p.measuredAt), y: p.value, y2: p.value2 }))}
              refs={data.refLines}
              days={days}
              format={(v) => fmt(v)}
              description={description}
            />
            <Text style={{ color: t.muted, fontSize: 13 }}>
              {data.refLines.length ? 'Dashed green lines mark the usual range. ' : ''}
              {isBp ? 'Blue is the top number, amber is the bottom number.' : ''}
            </Text>
          </Card>
          <Card>
            <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>Summary, last {days} days</Text>
            <Body>{s.count} reading{s.count === 1 ? '' : 's'}</Body>
            {isBp ? (
              <>
                <Body>Top number: {fmt(s.min)} to {fmt(s.max)}, average {fmt(s.avg)}</Body>
                <Body>Bottom number: {fmt(s.second?.min ?? null)} to {fmt(s.second?.max ?? null)}, average {fmt(s.second?.avg ?? null)}</Body>
              </>
            ) : (
              <Body>Lowest {fmt(s.min)}, highest {fmt(s.max)}, average {fmt(s.avg)} {u.unit}</Body>
            )}
          </Card>
        </>
      ) : !loading ? (
        <Card>
          <Body>No readings in the last {days} days.</Body>
        </Card>
      ) : null}

      {latest?.assessment ? <AssessmentCard assessment={latest.assessment} showCall={fresh} /> : null}

      {data?.about ? (
        <Card>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>About this reading</Text>
          <Body muted>{data.about}</Body>
        </Card>
      ) : null}

      <Button label="Add a reading" onPress={() => navigation.navigate('AddVital', { type })} />
      <Button label="See all readings" variant="secondary" onPress={() => navigation.navigate('History', { type })} />
      <AdBanner hidden={latest?.assessment?.level === 'emergency' || latest?.assessment?.level === 'doctor'} />
    </Screen>
  );
}
