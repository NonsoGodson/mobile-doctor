import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSource } from '../src/sources.ts';
import { assess, DEFAULT_RANGES } from '../src/rules.ts';

test('manual readings are always allowed, without a quality rating', () => {
  assert.equal(checkSource('bp', 'manual'), null);
  assert.equal(checkSource('heart_rate', 'manual'), null);
  assert.match(checkSource('bp', 'manual', 'good')!, /only applies to camera/);
});

test('the phone camera may only record heart rate and HRV, and must say how good it was', () => {
  assert.equal(checkSource('heart_rate', 'camera', 'good'), null);
  assert.equal(checkSource('hrv', 'camera', 'fair'), null);
  assert.match(checkSource('spo2', 'camera', 'good')!, /only measure heart rate/);
  assert.match(checkSource('bp', 'camera', 'good')!, /only measure heart rate/);
  assert.match(checkSource('heart_rate', 'camera')!, /quality rating/);
});

test('HRV is shown but not judged against a range', () => {
  assert.equal(assess('hrv', 40, null, null, DEFAULT_RANGES), null);
});

test('health apps may supply steps, sleep, resting heart rate, oxygen and weight, and nothing else', () => {
  for (const source of ['healthkit', 'health_connect'] as const) {
    for (const type of ['steps', 'sleep', 'heart_rate', 'spo2', 'weight']) assert.equal(checkSource(type, source), null, `${source} ${type}`);
    for (const type of ['bp', 'glucose', 'temperature', 'hrv', 'height']) assert.match(checkSource(type, source)!, /cannot be imported/);
    assert.match(checkSource('steps', source, 'good')!, /only applies to camera/);
  }
});
