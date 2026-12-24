import React, { useEffect, useState } from 'react';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { vitalsApi } from '../api/vitals';
import { Body, Button, Card, ErrorText, H1, Screen } from '../components/ui';
import { useBilling } from '../billing/store';
import { useAuth } from '../store/auth';
import { buildReportHtml, type ReportSection } from '../report/html';
import { useUnits } from '../vitals/prefs';
import { contextLabel, formatVital, META, pickUnit, sourceLabel, type Vital, type VitalType } from '../vitals/types';
import { useMeds } from '../meds/store';
import { Chip } from '../components/Chip';
import { View } from 'react-native';

const TYPES: VitalType[] = ['bp', 'glucose', 'heart_rate', 'resp_rate', 'spo2', 'weight', 'temperature'];
const RANGES = [30, 90];

export default function ReportScreen({ navigation }: any) {
  const tier = useBilling((s) => s.status?.tier);
  const units = useUnits((s) => s.units);
  const [days, setDays] = useState(30);
  const [withMeds, setWithMeds] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    useBilling.getState().load();
    useUnits.getState().load();
    const id = useAuth.getState().user?.id;
    if (id) useMeds.getState().load(id);
  }, []);

  if (tier !== 'premium') {
    return (
      <Screen>
        <H1>Doctor report</H1>
        <Card>
          <Body>Make a PDF of your readings that you can show or send to your doctor: dates, values, status, averages and your medicine list.</Body>
          <Button label="See Premium" onPress={() => navigation.navigate('Paywall')} />
        </Card>
      </Screen>
    );
  }

  async function make() {
    setBusy(true);
    setError(null);
    try {
      const sections: ReportSection[] = [];
      for (const type of TYPES) {
        const [trend, list] = await Promise.all([vitalsApi.trend(type, days), vitalsApi.list({ type, limit: 200 })]);
        const cutoff = Date.now() - days * 86_400_000;
        const items = list.items.filter((v: Vital) => Date.parse(v.measuredAt) >= cutoff);
        const u = pickUnit(type, units[type]);
        const s = trend.summary;
        const f = (n: number | null) => (n == null ? '-' : u.fromCanonical(n).toFixed(u.decimals));
        const summary = !s.count ? '' : type === 'bp'
          ? `${s.count} readings, average ${f(s.avg)}/${f(s.second?.avg ?? null)} mmHg`
          : `${s.count} readings, average ${f(s.avg)} ${u.unit}, lowest ${f(s.min)}, highest ${f(s.max)}`;
        sections.push({
          title: META[type].label,
          summary,
          rows: items.map((v) => ({
            when: new Date(v.measuredAt).toLocaleString(),
            value: formatVital(v, units[type]),
            status: v.assessment?.title ?? '',
            context: [contextLabel(type, v.context), sourceLabel(v.source, v.quality), v.note].filter(Boolean).join('. '),
          })),
        });
      }
      const medicines = withMeds ? useMeds.getState().meds.map((m) => `${m.name}${m.dose ? ` (${m.dose})` : ''}, daily at ${m.times.join(', ')}`) : [];
      const html = buildReportHtml({ generatedOn: new Date().toLocaleDateString(), days, sections, medicines });
      if (Platform.OS === 'web') {
        const w = window.open('', '_blank');
        if (w) { w.document.write(html); w.document.close(); w.print(); }
        return;
      }
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Health report' });
      else setError('Sharing is not available on this device.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not make the report');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <H1>Doctor report</H1>
      <Body muted>A PDF of your readings for a doctor visit. It is created on your phone and shared only where you choose.</Body>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {RANGES.map((d) => <Chip key={d} label={`Last ${d} days`} selected={days === d} onPress={() => setDays(d)} />)}
      </View>
      <Chip label={withMeds ? 'Include my medicine list' : 'Leave out my medicine list'} selected={withMeds} onPress={() => setWithMeds((v) => !v)} />
      <ErrorText>{error}</ErrorText>
      <Button label="Create report" onPress={make} loading={busy} />
    </Screen>
  );
}
