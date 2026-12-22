import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyAdMobSsv, rewardFromParams, trendPassEnd, TREND_PASS_MS } from '../src/rewardsCore.ts';
import { gateReading, FREE_LIMITS } from '../src/billing.ts';

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const keys = [{ keyId: '123', pem }];
const UID = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';

function signed(query: string, kid = '123') {
  const sig = crypto.sign('sha256', Buffer.from(query), privateKey).toString('base64url');
  return `${query}&signature=${sig}&key_id=${kid}`;
}
const base = `ad_network=5450213213286189855&ad_unit=1&reward_amount=1&reward_item=x&timestamp=${Date.now()}&transaction_id=T1&user_id=${UID}&custom_data=camera_save`;

test('a genuine Google callback verifies', () => {
  const r = verifyAdMobSsv(signed(base), keys);
  assert.equal(r.ok, true);
});
test('a tampered callback is refused', () => {
  const bad = signed(base).replace('camera_save', 'trend_day');
  assert.equal(verifyAdMobSsv(bad, keys).ok, false);
});
test('unknown key and missing signature are refused', () => {
  assert.equal(verifyAdMobSsv(signed(base, '999'), keys).ok, false);
  assert.equal(verifyAdMobSsv(base, keys).ok, false);
});
test('reward parsing', () => {
  const r = verifyAdMobSsv(signed(base), keys);
  assert.ok(r.ok);
  assert.deepEqual(rewardFromParams(r.params), { userId: UID, kind: 'camera_save', txId: 'T1' });
  assert.equal(rewardFromParams({ ...r.params, custom_data: 'free_premium' }), null);
  assert.equal(rewardFromParams({ ...r.params, user_id: 'nope' }), null);
  assert.equal(rewardFromParams({ ...r.params, timestamp: String(Date.now() - 5 * 86_400_000) }), null);
});
test('trend pass lasts 24 hours', () => {
  const now = Date.now();
  assert.equal(trendPassEnd(null, now), null);
  assert.equal(trendPassEnd(now - 1000, now), now - 1000 + TREND_PASS_MS);
  assert.equal(trendPassEnd(now - TREND_PASS_MS - 1, now), null);
});
test('earned credits raise the free camera limit by one each', () => {
  const r = { type: 'heart_rate', source: 'camera' };
  assert.notEqual(gateReading(false, r, FREE_LIMITS.cameraSavesPer30Days), null);
  assert.equal(gateReading(false, r, FREE_LIMITS.cameraSavesPer30Days, 1), null);
  assert.notEqual(gateReading(false, r, FREE_LIMITS.cameraSavesPer30Days + 1, 1), null);
});
