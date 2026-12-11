import test from 'node:test';
import assert from 'node:assert/strict';
import { decideRefresh, GRACE_MS } from '../src/refresh.ts';

const NOW = Date.parse('2026-11-26T12:00:00Z');
const ago = (ms: number) => new Date(NOW - ms);
const later = (ms: number) => new Date(NOW + ms);

test('an unknown token is refused', () => {
  assert.equal(decideRefresh(undefined, NOW), 'unknown');
});

test('a live token is accepted, an expired one is not', () => {
  assert.equal(decideRefresh({ revoked_at: null, expires_at: later(1000) }, NOW), 'ok');
  assert.equal(decideRefresh({ revoked_at: null, expires_at: ago(1000) }, NOW), 'expired');
});

test('a token spent moments ago (second tab, retry) gets a grace refresh', () => {
  assert.equal(decideRefresh({ revoked_at: ago(2_000), expires_at: later(1000) }, NOW), 'grace');
  assert.equal(decideRefresh({ revoked_at: ago(GRACE_MS), expires_at: later(1000) }, NOW), 'grace');
});

test('a token spent long ago and replayed is treated as stolen', () => {
  assert.equal(decideRefresh({ revoked_at: ago(GRACE_MS + 1), expires_at: later(1000) }, NOW), 'reuse');
  assert.equal(decideRefresh({ revoked_at: ago(3_600_000), expires_at: later(1000) }, NOW), 'reuse');
});

test('dates may arrive as strings from the database', () => {
  assert.equal(decideRefresh({ revoked_at: ago(1_000).toISOString(), expires_at: later(5000).toISOString() }, NOW), 'grace');
});
