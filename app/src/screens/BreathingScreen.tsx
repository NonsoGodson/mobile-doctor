import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { AdBanner } from '../ads/AdBanner';
import { Chip } from '../components/Chip';
import { Body, Button, Card, H1, Screen } from '../components/ui';
import { useTheme } from '../theme';

const PATTERNS = {
  calm: { label: 'Calm (in 4, out 6)', steps: [{ say: 'Breathe in', s: 4, to: 1 }, { say: 'Breathe out', s: 6, to: 0.55 }] },
  box: { label: 'Box (4-4-4-4)', steps: [{ say: 'Breathe in', s: 4, to: 1 }, { say: 'Hold', s: 4, to: 1 }, { say: 'Breathe out', s: 4, to: 0.55 }, { say: 'Hold', s: 4, to: 0.55 }] },
} as const;
type PatternKey = keyof typeof PATTERNS;
const LENGTHS = [1, 3, 5];

export default function BreathingScreen() {
  const t = useTheme();
  const [pattern, setPattern] = useState<PatternKey>('calm');
  const [minutes, setMinutes] = useState(3);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [say, setSay] = useState('');
  const [left, setLeft] = useState(0);
  const scale = useRef(new Animated.Value(0.55)).current;
  const stop = useRef(false);

  useEffect(() => () => { stop.current = true; scale.stopAnimation(); }, [scale]);

  async function start() {
    stop.current = false;
    setDone(false);
    setRunning(true);
    const end = Date.now() + minutes * 60_000;
    setLeft(minutes * 60);
    const tick = setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 500);
    scale.setValue(0.55);
    const steps = PATTERNS[pattern].steps;
    outer: while (Date.now() < end) {
      for (const st of steps) {
        if (stop.current || Date.now() >= end) break outer;
        setSay(st.say);
        await new Promise<void>((res) =>
          Animated.timing(scale, { toValue: st.to, duration: st.s * 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }).start(() => res()),
        );
      }
    }
    clearInterval(tick);
    setRunning(false);
    setDone(!stop.current);
  }

  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <Screen>
      <H1>Guided breathing</H1>
      <Body muted>Slow breathing can help you feel calmer. If you feel dizzy, stop and breathe normally.</Body>
      {!running ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {(Object.keys(PATTERNS) as PatternKey[]).map((k) => (
              <Chip key={k} label={PATTERNS[k].label} selected={pattern === k} onPress={() => setPattern(k)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {LENGTHS.map((m) => (
              <Chip key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />
            ))}
          </View>
          {done ? (
            <Card>
              <Body>Well done. Notice how you feel.</Body>
            </Card>
          ) : null}
          <Button label={done ? 'Go again' : 'Start'} onPress={start} />
        </>
      ) : (
        <>
          <View style={{ alignItems: 'center', justifyContent: 'center', height: 280 }}>
            <Animated.View
              accessibilityLabel={say}
              style={{ width: 240, height: 240, borderRadius: 120, backgroundColor: t.primary, opacity: 0.85, transform: [{ scale }] }}
            />
            <Text accessibilityLiveRegion="polite" style={{ position: 'absolute', color: t.onPrimary, fontSize: 22, fontWeight: '700' }}>{say}</Text>
          </View>
          <Body muted>{mm} left</Body>
          <Button label="Stop" variant="secondary" onPress={() => { stop.current = true; scale.stopAnimation(); }} />
        </>
      )}
      <AdBanner hidden={running} />
    </Screen>
  );
}
