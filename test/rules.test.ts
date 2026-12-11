import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, DEFAULT_RANGES, normalizeRanges } from '../src/rules.ts';

const R = DEFAULT_RANGES;
const mmol = (mg: number) => Math.round((mg / 18.016) * 100) / 100; // how the server stores glucose
const lvl = (t: string, v: number, v2: number | null = null, c: string | null = null, r = R) =>
  assess(t, v, v2, c, r)?.level;

test('blood pressure bands (AHA)', () => {
  assert.equal(lvl('bp', 118, 78), 'normal');
  assert.equal(lvl('bp', 125, 78), 'watch');
  assert.equal(lvl('bp', 135, 85), 'watch');
  assert.equal(lvl('bp', 140, 85), 'doctor');
  assert.equal(lvl('bp', 130, 90), 'doctor');
  assert.equal(lvl('bp', 181, 100), 'emergency');
  assert.equal(lvl('bp', 150, 121), 'emergency');
  assert.equal(lvl('bp', 180, 120), 'doctor'); // "higher than" 180/120
  assert.equal(lvl('bp', 85, 55), 'watch');
  assert.equal(lvl('bp', 75, 50), 'doctor');
});

test('blood pressure respects a custom normal ceiling', () => {
  const custom = normalizeRanges({ sysNormalMax: 129, diaNormalMax: 84 });
  assert.equal(lvl('bp', 125, 80, null, custom), 'normal');
  assert.equal(lvl('bp', 135, 80, null, custom), 'watch');
});

test('fasting glucose bands (ADA), stored as mmol/L', () => {
  assert.equal(lvl('glucose', mmol(95), null, 'fasting'), 'normal');
  assert.equal(lvl('glucose', mmol(99), null, 'fasting'), 'normal');
  assert.equal(lvl('glucose', mmol(100), null, 'fasting'), 'watch');
  assert.equal(lvl('glucose', mmol(125), null, 'fasting'), 'watch');
  assert.equal(lvl('glucose', mmol(126), null, 'fasting'), 'doctor');
});

test('non-fasting glucose bands', () => {
  assert.equal(lvl('glucose', mmol(139), null, 'after_meal'), 'normal');
  assert.equal(lvl('glucose', mmol(140), null, 'after_meal'), 'watch');
  assert.equal(lvl('glucose', mmol(199), null, 'random'), 'watch');
  assert.equal(lvl('glucose', mmol(200), null, null), 'doctor');
  assert.equal(assess('glucose', mmol(320), null, null, R)?.title, 'Very high blood sugar');
});

test('low glucose', () => {
  assert.equal(lvl('glucose', mmol(70), null, 'fasting'), 'normal');
  assert.equal(lvl('glucose', mmol(69), null, 'fasting'), 'doctor');
  assert.equal(lvl('glucose', mmol(54), null, null), 'doctor');
  assert.equal(lvl('glucose', mmol(53), null, null), 'emergency');
});

test('oxygen level', () => {
  assert.equal(lvl('spo2', 98), 'normal');
  assert.equal(lvl('spo2', 95), 'normal');
  assert.equal(lvl('spo2', 94), 'watch');
  assert.equal(lvl('spo2', 93), 'watch');
  assert.equal(lvl('spo2', 92), 'emergency');
  const copd = normalizeRanges({ spo2NormalMin: 88 });
  assert.equal(lvl('spo2', 88, null, null, copd), 'normal');
  assert.equal(lvl('spo2', 86, null, null, copd), 'watch');
  assert.equal(lvl('spo2', 85, null, null, copd), 'emergency');
});

test('resting heart rate', () => {
  assert.equal(lvl('heart_rate', 72), 'normal');
  assert.equal(lvl('heart_rate', 55), 'watch');
  assert.equal(lvl('heart_rate', 105), 'watch');
  assert.equal(lvl('heart_rate', 45), 'doctor');
  assert.equal(lvl('heart_rate', 130), 'doctor');
  assert.equal(lvl('heart_rate', 30), 'emergency');
  assert.equal(lvl('heart_rate', 160), 'emergency');
  assert.equal(lvl('heart_rate', 150, null, 'after_exercise'), 'info');
});

test('temperature (adult, oral)', () => {
  assert.equal(lvl('temperature', 36.8), 'normal');
  assert.equal(lvl('temperature', 37.7), 'watch');
  assert.equal(lvl('temperature', 38.2), 'watch');
  assert.equal(assess('temperature', 38.2, null, null, R)?.title, 'Fever');
  assert.equal(lvl('temperature', 39.5), 'doctor');
  assert.equal(lvl('temperature', 40.1), 'emergency');
  assert.equal(lvl('temperature', 35.5), 'watch');
  assert.equal(lvl('temperature', 34.5), 'doctor');
  assert.equal(lvl('temperature', 31.5), 'emergency');
});

test('weight and height are not judged', () => {
  assert.equal(assess('weight', 70, null, null, R), null);
  assert.equal(assess('height', 170, null, null, R), null);
});

test('stored ranges are clamped to safe limits', () => {
  const r = normalizeRanges({ spo2NormalMin: 70, sysNormalMax: 200, hrNormalMin: 5 });
  assert.equal(r.spo2NormalMin, 88);
  assert.equal(r.sysNormalMax, 139);
  assert.equal(r.hrNormalMin, 40);
});
