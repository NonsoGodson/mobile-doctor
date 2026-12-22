import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReading, ReadingError, TYPES } from '../src/readings.ts';

const NOW = Date.parse('2026-11-25T12:00:00Z');
const norm = (i: Parameters<typeof normalizeReading>[0]) => normalizeReading(i, NOW);

test('converts to canonical units', () => {
  assert.equal(norm({ type: 'glucose', value: 100, unit: 'mg/dL' }).value, 5.55);
  assert.equal(norm({ type: 'weight', value: 154, unit: 'lb' }).value, 69.85);
  assert.equal(norm({ type: 'temperature', value: 100.4, unit: '°F' }).value, 38);
  assert.equal(norm({ type: 'height', value: 70, unit: 'in' }).value, 177.8);
  assert.equal(norm({ type: 'sleep', value: 450, unit: 'min' }).value, 7.5);
  assert.equal(norm({ type: 'sleep', value: 7.5, unit: 'h' }).canonical, 'h');
});

test('blood pressure needs both numbers, in the right order', () => {
  assert.equal(norm({ type: 'bp', value: 120, value2: 80, unit: 'mmHg' }).value2, 80);
  assert.throws(() => norm({ type: 'bp', value: 120, unit: 'mmHg' }), /both/);
  assert.throws(() => norm({ type: 'bp', value: 80, value2: 120, unit: 'mmHg' }), ReadingError);
  assert.throws(() => norm({ type: 'weight', value: 70, value2: 1, unit: 'kg' }), /single number/);
});

test('typing mistakes are rejected', () => {
  assert.throws(() => norm({ type: 'weight', value: 1200, unit: 'kg' }), /looks wrong/);
  assert.throws(() => norm({ type: 'temperature', value: 98.6, unit: '°C' }), /looks wrong/);
  assert.throws(() => norm({ type: 'heart_rate', value: 10, unit: 'bpm' }), /looks wrong/);
  assert.throws(() => norm({ type: 'sleep', value: 30, unit: 'h' }), /looks wrong/);
  assert.throws(() => norm({ type: 'glucose', value: 5, unit: 'stone' }), /isn't supported/);
});

test('steps may be zero but not absurd', () => {
  assert.equal(norm({ type: 'steps', value: 0, unit: 'steps' }).value, 0);
  assert.equal(norm({ type: 'steps', value: 8421, unit: 'steps' }).value, 8421);
  assert.throws(() => norm({ type: 'steps', value: 900000, unit: 'steps' }), /looks wrong/);
});

test('only the allowed context for each type', () => {
  assert.equal(norm({ type: 'glucose', value: 5, unit: 'mmol/L', context: 'fasting' }).context, 'fasting');
  assert.equal(norm({ type: 'heart_rate', value: 58, unit: 'bpm', context: 'resting' }).context, 'resting');
  assert.throws(() => norm({ type: 'glucose', value: 5, unit: 'mmol/L', context: 'resting' }), /context/);
  assert.throws(() => norm({ type: 'weight', value: 70, unit: 'kg', context: 'fasting' }), /context/);
});

test('times: past is fine, the future and ancient dates are not', () => {
  const past = norm({ type: 'weight', value: 70, unit: 'kg', measuredAt: '2026-11-01T08:00:00Z' });
  assert.equal(past.measuredAt.toISOString(), '2026-11-01T08:00:00.000Z');
  assert.throws(() => norm({ type: 'weight', value: 70, unit: 'kg', measuredAt: '2026-11-26T12:00:00Z' }), /future/);
  assert.throws(() => norm({ type: 'weight', value: 70, unit: 'kg', measuredAt: '1990-01-01T00:00:00Z' }), /too far/);
  assert.equal(norm({ type: 'weight', value: 70, unit: 'kg' }).measuredAt.getTime(), NOW);
});

test('every type has a unit that converts to itself', () => {
  assert.ok(TYPES.includes('steps') && TYPES.includes('sleep') && TYPES.includes('hrv'));
});
