import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isPremiumRequired } from '../billing/gating';
import { Linking, Text, View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCameraDevice, useCameraPermission } from 'react-native-vision-camera';
import { vitalsApi } from '../api/vitals';
import { AssessmentCard } from '../components/AssessmentCard';
import { Chip } from '../components/Chip';
import { RewardedOffer } from '../ads/RewardedOffer';
import { useBilling } from '../billing/store';
import { LiveWave } from '../components/LiveWave';
import { Body, Button, Card, ErrorText, H1, Screen } from '../components/ui';
import { PpgCamera } from '../ppg/PpgCamera.native';
import { analyzePpg, isFingerOn, type PpgResult, type RawSample } from '../ppg/analyze';
import { useTheme } from '../theme';
import type { Vital } from '../vitals/types';

const MEASURE_MS = 45_000; // 3 s warm-up and 2 s of filter edges are skipped, leaving 40 s: enough to find a breathing rhythm
const FINGER_HOLD_MS = 1_500; // finger must be steady this long before measuring starts
const FINGER_LOST_MS = 1_200; // finger off this long restarts the check
const FIND_TIMEOUT_MS = 40_000;

type Phase = 'intro' | 'finding' | 'measuring' | 'result' | 'failed' | 'saved';

export default function HeartCheckScreen({ navigation }: any) {
  const t = useTheme();
  const tier = useBilling((s) => s.status?.tier);
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');

  const [phase, setPhaseState] = useState<Phase>('intro');
  const phaseRef = useRef<Phase>('intro');
  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const samples = useRef<RawSample[]>([]);
  const fingerSince = useRef<number | null>(null);
  const lostSince = useRef<number | null>(null);
  const startedAt = useRef(0);
  const findStarted = useRef(0);
  const latestOn = useRef(false);
  const [, setTick] = useState(0);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PpgResult | null>(null);
  const [context, setContext] = useState<'resting' | 'after_exercise'>('resting');
  const [saved, setSaved] = useState<Vital | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsPremium, setNeedsPremium] = useState(false);
  const [waveWidth, setWaveWidth] = useState(0);

  // Called about 30 times a second with the average red and green of the camera picture.
  const onSample = useCallback(
    (frameTime: number, r: number, g: number) => {
      const now = Date.now();
      const on = isFingerOn(r, g);
      latestOn.current = on;
      const p = phaseRef.current;
      if (p === 'finding') {
        if (!on) { fingerSince.current = null; return; }
        if (fingerSince.current === null) fingerSince.current = now;
        else if (now - fingerSince.current >= FINGER_HOLD_MS) {
          samples.current = [];
          startedAt.current = now;
          lostSince.current = null;
          setMessage(null);
          setPhase('measuring');
        }
      } else if (p === 'measuring') {
        if (on) {
          lostSince.current = null;
          samples.current.push({ t: frameTime, v: r });
        } else if (lostSince.current === null) lostSince.current = now;
        else if (now - lostSince.current > FINGER_LOST_MS) {
          fingerSince.current = null;
          findStarted.current = now;
          setMessage('Your finger moved off the camera. Cover it again and we will restart.');
          setPhase('finding');
        }
      }
    },
    [setPhase],
  );

  const onCameraError = useCallback(
    (m: string) => {
      setError(m);
      setPhase('failed');
    },
    [setPhase],
  );

  const finish = useCallback(() => {
    const res = analyzePpg(samples.current);
    setResult(res);
    setPhase(res.quality === 'poor' ? 'failed' : 'result');
  }, [setPhase]);

  const running = phase === 'finding' || phase === 'measuring';

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const now = Date.now();
      if (phaseRef.current === 'measuring' && now - startedAt.current >= MEASURE_MS) finish();
      else if (phaseRef.current === 'finding' && now - findStarted.current > FIND_TIMEOUT_MS) {
        setError('We could not find your finger on the camera.');
        setPhase('failed');
      }
      setTick((n) => n + 1);
    }, 150);
    return () => clearInterval(id);
  }, [running, finish, setPhase]);

  useEffect(() => {
    if (!running) return;
    activateKeepAwakeAsync('heart-check');
    return () => {
      deactivateKeepAwake('heart-check');
    };
  }, [running]);

  async function start() {
    setError(null);
    setMessage(null);
    setResult(null);
    setSaved(null);
    const ok = hasPermission || (await requestPermission());
    if (!ok) return setError('Camera access is off. Turn it on in your phone settings to use the heart check.');
    if (!device) return setError('No back camera was found on this phone.');
    if (!device.hasTorch) return setError('This phone has no flash, which the heart check needs to light your fingertip.');
    samples.current = [];
    fingerSince.current = null;
    findStarted.current = Date.now();
    setPhase('finding');
  }

  async function save() {
    if (!result?.bpm) return;
    setBusy(true);
    setError(null);
    try {
      const r = await vitalsApi.create({
        type: 'heart_rate', value: result.bpm, unit: 'bpm', context,
        source: 'camera', quality: result.quality === 'good' ? 'good' : 'fair',
      });
      if (result.hrvMs !== null && context === 'resting') {
        try {
          await vitalsApi.create({ type: 'hrv', value: result.hrvMs, unit: 'ms', source: 'camera', quality: 'good' });
        } catch {
          /* heart rate is saved; HRV is a bonus */
        }
      }
      if (result.breathsPerMin !== null && context === 'resting') {
        try {
          await vitalsApi.create({ type: 'resp_rate', value: result.breathsPerMin, unit: 'br/min', source: 'camera', quality: 'good' });
        } catch {
          /* heart rate is saved; breathing rate is a bonus */
        }
      }
      setSaved(r.item);
      setPhase('saved');
    } catch (e: any) {
      setNeedsPremium(isPremiumRequired(e));
      setError(e?.message ?? 'Could not save this reading');
    } finally {
      setBusy(false);
    }
  }

  // A rolling trace for the screen: recent red values with the slow drift removed, flipped so beats point up.
  const recent = samples.current.slice(-150).map((s) => s.v);
  const wave = recent.map((v, i) => {
    const from = Math.max(0, i - 15);
    const win = recent.slice(from, i + 1);
    return -(v - win.reduce((a, b) => a + b, 0) / win.length);
  });

  const elapsed = Date.now() - startedAt.current;
  const progress = phase === 'measuring' ? Math.min(elapsed / MEASURE_MS, 1) : 0;
  const secondsLeft = Math.max(0, Math.ceil((MEASURE_MS - elapsed) / 1000));

  if (phase === 'intro') {
    return (
      <Screen>
        <H1>Heart check</H1>
        <Card>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>How it works</Text>
          <Body>1. Sit down and rest for 5 minutes. Stay calm and still.</Body>
          <Body>2. Cover the camera and flash on the back of your phone with your fingertip. Press gently. Pressing hard blocks the blood flow.</Body>
          <Body>3. Stay still and quiet for about 45 seconds.</Body>
        </Card>
        <Card>
          <Body muted>
            This is an estimate from your phone camera, not a medical test. It cannot find heart rhythm problems.
            If you have chest pain, fainting or a racing heart, get medical help instead.
          </Body>
        </Card>
        <ErrorText>{error}</ErrorText>
        {error?.includes('settings') ? <Button label="Open phone settings" variant="secondary" onPress={() => Linking.openSettings()} /> : null}
        <Button label="Start heart check" onPress={start} />
        <Button label="Back" variant="secondary" onPress={() => navigation.goBack()} />
      </Screen>
    );
  }

  if (running) {
    const detected = latestOn.current;
    return (
      <Screen>
        <H1>{phase === 'finding' ? 'Cover the camera' : 'Measuring'}</H1>
        <View
          accessible
          accessibilityLabel="Camera preview. It turns red when your finger covers the lens."
          style={{ width: 96, height: 96, borderRadius: 48, overflow: 'hidden', alignSelf: 'center', backgroundColor: '#000' }}
        >
          <PpgCamera active onSample={onSample} onError={onCameraError} />
        </View>
        <Text accessibilityLiveRegion="polite" style={{ color: t.text, fontSize: 18, textAlign: 'center', fontWeight: '600' }}>
          {phase === 'finding'
            ? message ?? (detected ? 'Good. Hold still...' : 'Cover the camera and the flash with your fingertip.')
            : detected ? `Hold still. ${secondsLeft} seconds left.` : 'Keep your finger on the camera.'}
        </Text>
        <View onLayout={(e) => setWaveWidth(e.nativeEvent.layout.width)}>
          <LiveWave values={wave} width={waveWidth} active={phase === 'measuring' && detected} />
        </View>
        {phase === 'measuring' ? (
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
            style={{ height: 10, borderRadius: 5, backgroundColor: t.border, overflow: 'hidden' }}
          >
            <View style={{ height: 10, width: `${progress * 100}%`, backgroundColor: t.primary }} />
          </View>
        ) : null}
        <Body muted>Press lightly, breathe normally and do not talk.</Body>
        <Button label="Cancel" variant="secondary" onPress={() => setPhase('intro')} />
      </Screen>
    );
  }

  if (phase === 'failed') {
    return (
      <Screen>
        <H1>We could not get a clear reading</H1>
        <Card>
          <Body>{error ?? result?.reason ?? 'The signal was not clear enough.'}</Body>
          <Body muted>
            Tips: rest first, cover both the lens and the flash, press lightly, keep your hand and phone
            still on a table, and avoid cold fingers. Warm your hands if they are cold.
          </Body>
        </Card>
        <Button label="Try again" onPress={() => { setError(null); setPhase('intro'); }} />
        <Button label="Add a reading by hand" variant="secondary" onPress={() => navigation.navigate('AddVital', { type: 'heart_rate' })} />
      </Screen>
    );
  }

  if (phase === 'saved' && saved) {
    return (
      <Screen>
        <H1>Reading saved</H1>
        <Body>Heart rate: {Math.round(saved.value)} bpm (phone camera estimate)</Body>
        {saved.assessment ? <AssessmentCard assessment={saved.assessment} /> : null}
        <Body muted>Camera estimates can be off by a few beats. Measure again if the result surprises you.</Body>
        {tier === 'free' ? (
          <Card>
            <Body>Premium saves every check, adds a doctor report, weekly insights and removes ads.</Body>
            <Button label="Try Premium" variant="secondary" onPress={() => navigation.navigate('Paywall')} />
          </Card>
        ) : null}
        <Button label="Done" onPress={() => navigation.goBack()} />
        <Button label="Measure again" variant="secondary" onPress={() => setPhase('intro')} />
      </Screen>
    );
  }

  // phase === 'result'
  return (
    <Screen>
      <H1>Your heart check</H1>
      <Card>
        <Text style={{ color: t.muted, fontSize: 14 }}>Heart rate (estimate)</Text>
        <Text style={{ color: t.text, fontSize: 44, fontWeight: '700' }}>{result?.bpm} bpm</Text>
        <Body muted>
          {result?.quality === 'good' ? 'Good signal.' : 'Fair signal. Treat this as a rough guide.'}
        </Body>
        {result?.breathsPerMin != null ? (
          <Body>Breathing rate: about {result.breathsPerMin} breaths a minute (rough estimate)</Body>
        ) : (
          <Body muted>Breathing rate needs a very steady signal, so none is shown this time.</Body>
        )}
        {result?.hrvMs != null ? (
          <Body>Heart rate variability: about {result.hrvMs} ms (rough estimate)</Body>
        ) : (
          <Body muted>Heart rate variability needs a cleaner signal, so none is shown.</Body>
        )}
      </Card>
      <View style={{ gap: 8 }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>How were you just before this?</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Resting" selected={context === 'resting'} onPress={() => setContext('resting')} />
          <Chip label="After activity" selected={context === 'after_exercise'} onPress={() => setContext('after_exercise')} />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      {needsPremium ? (
        <>
          <RewardedOffer
            kind="camera_save"
            title="You have used your free saved checks. Watch a short video to save this one."
            button="Watch a video to save this check"
            onGranted={() => { setNeedsPremium(false); setError(null); }}
          />
          <Button label="See Premium" onPress={() => navigation.navigate('Paywall')} />
        </>
      ) : null}
      <Button label="Save to my readings" onPress={save} loading={busy} />
      <Button label="Measure again" variant="secondary" onPress={() => setPhase('intro')} />
    </Screen>
  );
}
