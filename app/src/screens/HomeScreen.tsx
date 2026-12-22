import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { vitalsApi } from '../api/vitals';
import { AssessmentCard } from '../components/AssessmentCard';
import { StatusBadge } from '../components/StatusBadge';
import { Body, Button, Card, Disclaimer, ErrorText, H1, Screen } from '../components/ui';
import { autoSyncIfDue } from '../healthsync/sync';
import { useBilling } from '../billing/store';
import { AdBanner } from '../ads/AdBanner';
import { GetTheApp } from '../components/GetTheApp';

import { useAuth } from '../store/auth';
import { useTheme } from '../theme';
import { useUnits } from '../vitals/prefs';
import { META, TYPE_ORDER, Vital, bmi, formatVital } from '../vitals/types';

const DAY = 86_400_000;

export default function HomeScreen({ navigation }: any) {
  const t = useTheme();
  const user = useAuth((s) => s.user);
  const tier = useBilling((s) => s.status?.tier);
  const units = useUnits((s) => s.units);
  const loadUnits = useUnits((s) => s.load);
  const [latest, setLatest] = useState<Vital[] | null>(null);
  const [alerts, setAlerts] = useState<Vital[]>([]);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadUnits();
      const load = () =>
        Promise.all([vitalsApi.latest(), vitalsApi.alerts()])
          .then(([l, a]) => {
            if (!alive) return;
            setLatest(l.items);
            setAlerts(a.items);
            setError(null);
          })
          .catch((e) => alive && setError(e?.message ?? 'Could not load your readings'));
      // Show what we have first, then sync from the health app if it is on and due, then refresh.
      load()
        .then(() => autoSyncIfDue())
        .then((synced) => (synced && alive ? load() : undefined));
      return () => {
        alive = false;
      };
    }, [loadUnits]),
  );

  const byType = new Map((latest ?? []).map((v) => [v.type, v]));
  const bmiValue = bmi(byType.get('weight')?.value, byType.get('height')?.value);
  const shown = TYPE_ORDER.filter((k) => byType.has(k));
  const urgent = (latest ?? []).find(
    (v) => v.assessment?.level === 'emergency' && Date.now() - Date.parse(v.measuredAt) < DAY,
  );

  const open = (type: Vital['type']) => navigation.navigate('Trend', { type });

  return (
    <Screen>
      <H1>Your health</H1>
      <Body muted>Signed in as {user?.email}</Body>
      {user && !user.emailVerified ? (
        <Card>
          <Body>Verify your email so you can recover your account if you forget your password.</Body>
          <Button label="Verify email" onPress={() => navigation.navigate('VerifyEmail')} />
        </Card>
      ) : null}

      <ErrorText>{error}</ErrorText>

      {urgent?.assessment ? (
        <>
          <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>
            Your latest {META[urgent.type].label.toLowerCase()} reading needs attention
          </Text>
          <AssessmentCard assessment={urgent.assessment} />
        </>
      ) : null}

      {alerts.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>
            Needs attention, last 7 days
          </Text>
          {alerts.slice(0, 5).map((v) => (
            <Pressable
              key={v.id}
              accessibilityRole="button"
              accessibilityLabel={`${META[v.type].label} ${formatVital(v, units[v.type])}, ${v.assessment?.title}. Open chart`}
              onPress={() => open(v.type)}
            >
              <Card>
                {v.assessment ? <StatusBadge level={v.assessment.level} /> : null}
                <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>
                  {META[v.type].label}: {formatVital(v, units[v.type])}
                </Text>
                <Text style={{ color: t.muted, fontSize: 14 }}>
                  {v.assessment?.title}, {new Date(v.measuredAt).toLocaleDateString()}
                </Text>
              </Card>
            </Pressable>
          ))}
        </View>
      ) : null}

      {latest && shown.length === 0 ? (
        <Card>
          <Body>No readings yet.</Body>
          <Body muted>Add a blood pressure, blood sugar, weight or other reading to start your history.</Body>
        </Card>
      ) : null}

      {shown.length > 0 ? (
        <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>Latest readings</Text>
      ) : null}
      {shown.map((k) => {
        const v = byType.get(k)!;
        return (
          <Pressable
            key={k}
            accessibilityRole="button"
            accessibilityLabel={`${META[k].label} ${formatVital(v, units[k])}${v.assessment ? ', ' + v.assessment.title : ''}. Open chart`}
            onPress={() => open(k)}
          >
            <Card>
              <Text style={{ color: t.muted, fontSize: 14 }}>{META[k].label}</Text>
              <Text style={{ color: t.text, fontSize: 26, fontWeight: '700' }}>{formatVital(v, units[k])}</Text>
              {v.assessment ? <StatusBadge level={v.assessment.level} /> : null}
              <Text style={{ color: t.muted, fontSize: 14 }}>{new Date(v.measuredAt).toLocaleString()}</Text>
            </Card>
          </Pressable>
        );
      })}
      {bmiValue ? (
        <Card>
          <Text style={{ color: t.muted, fontSize: 14 }}>Body mass index (BMI)</Text>
          <Text style={{ color: t.text, fontSize: 26, fontWeight: '700' }}>{bmiValue}</Text>
          <Text style={{ color: t.muted, fontSize: 14 }}>
            From your latest weight and height. For adults 18 and over. Less reliable for athletes, pregnancy and older adults.
          </Text>
        </Card>
      ) : null}

      <View style={{ gap: 12 }}>
        <Button label="Check heart rate with camera" onPress={() => navigation.navigate('HeartCheck')} />
        <Button label="Add a reading" variant="secondary" onPress={() => navigation.navigate('AddVital')} />
        <Button label="Guided breathing" variant="secondary" onPress={() => navigation.navigate('Breathing')} />
        <Button label="Medicine reminders" variant="secondary" onPress={() => navigation.navigate('Medications')} />
        <Button label="Weekly insights" variant="secondary" onPress={() => navigation.navigate('Insights')} />
        <Button label="Doctor report (PDF)" variant="secondary" onPress={() => navigation.navigate('Report')} />
        <Button label="See history" variant="secondary" onPress={() => navigation.navigate('History')} />
        {tier === 'free' ? <Button label="Get Premium" variant="secondary" onPress={() => navigation.navigate('Paywall')} /> : null}
        <Button label="Settings and privacy" variant="secondary" onPress={() => navigation.navigate('Settings')} />
      </View>
      <AdBanner hidden={!!urgent || alerts.length > 0} />
      <GetTheApp />
      <Disclaimer />
    </Screen>
  );
}
