import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePpg, fuseBreathing, respSpectrum } from '../src/ppg/analyze.ts';

// Small seeded random generator so the tests repeat exactly.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** A made-up fingertip recording: heartbeat plus optional breathing effects on brightness, beat size and beat timing. */
function fake(opts: { bpm?: number; br?: number; drift?: number; amp?: number; rsa?: number; noise?: number; seconds?: number; seed?: number }) {
  const { bpm = 72, br = 15, drift = 0, amp = 0, rsa = 0, noise = 0.15, seconds = 50, seed = 1 } = opts;
  const rand = rng(seed);
  const fs = 30;
  const f = br / 60;
  // Beat times: the gap between beats swings with breathing (respiratory sinus arrhythmia).
  const beats: number[] = [];
  let t = 0.4;
  while (t < seconds + 2) {
    beats.push(t);
    t += 60 / bpm + rsa * Math.sin(2 * Math.PI * f * t);
  }
  const out: { t: number; v: number }[] = [];
  for (let i = 0; i < seconds * fs; i++) {
    const ts = i / fs;
    let v = 150;
    v += drift * Math.sin(2 * Math.PI * f * ts + 0.7);
    const gain = 1 + amp * Math.sin(2 * Math.PI * f * ts + 1.3);
    for (const b of beats) {
      const d = ts - b;
      if (d > -0.3 && d < 0.8) v += gain * 2 * Math.exp(-((d - 0.1) ** 2) / (2 * 0.07 ** 2)); // one pulse
    }
    v += (rand() - 0.5) * 2 * noise;
    out.push({ t: ts * 1000, v });
  }
  return out;
}

test('finds the breathing rate when all three signs are present', () => {
  for (const br of [10, 15, 20, 26]) {
    const r = analyzePpg(fake({ br, drift: 1.5, amp: 0.25, rsa: 0.04 }));
    assert.equal(r.quality, 'good', `quality at ${br}`);
    assert.ok(r.breathsPerMin !== null, `rate found at ${br}`);
    assert.ok(Math.abs(r.breathsPerMin! - br) <= 2, `got ${r.breathsPerMin} for ${br}`);
  }
});

test('two agreeing signs are enough', () => {
  const r = analyzePpg(fake({ br: 16, drift: 1.5, amp: 0.25, rsa: 0 }));
  assert.ok(r.breathsPerMin !== null && Math.abs(r.breathsPerMin - 16) <= 2, String(r.breathsPerMin));
});

test('reports nothing when there is no breathing rhythm in the signal', () => {
  let wrong = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const r = analyzePpg(fake({ br: 15, seed }));
    if (r.breathsPerMin !== null) wrong++;
  }
  assert.ok(wrong <= 1, `false readings: ${wrong} of 8`);
});

test('reports nothing when the signs disagree', () => {
  assert.equal(fuseBreathing([{ bpm: 12, prominence: 30 }, { bpm: 20, prominence: 30 }, null]), null);
});

test('ignores weak, unclear rhythms', () => {
  assert.equal(fuseBreathing([{ bpm: 15, prominence: 3 }, { bpm: 15, prominence: 4 }, { bpm: 15, prominence: 2 }]), null);
});

test('a single clear sign is not enough on its own', () => {
  assert.equal(fuseBreathing([{ bpm: 15, prominence: 50 }, null, { bpm: 25, prominence: 2 }]), null);
});

test('averages agreeing signs, favouring the clearer one', () => {
  assert.equal(fuseBreathing([{ bpm: 14, prominence: 10 }, { bpm: 16, prominence: 10 }, null]), 15);
});

test('a short recording gives no spectrum', () => {
  assert.equal(respSpectrum(new Array(30).fill(0).map((_, i) => Math.sin(i)), 4), null);
});

test('recordings under 30 seconds give no breathing rate', () => {
  const r = analyzePpg(fake({ br: 15, drift: 1.5, amp: 0.25, rsa: 0.04, seconds: 26 }));
  assert.equal(r.breathsPerMin, null);
});
