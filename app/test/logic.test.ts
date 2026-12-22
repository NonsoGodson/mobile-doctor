import test from 'node:test';
import assert from 'node:assert/strict';
import { activeMeds, canAddMedication, checkMedication, nextDose, normalizeTime, reminderText, sortedTimes } from '../src/meds/logic.ts';
import { summarizeWindow, weekLines } from '../src/insights/logic.ts';
import { buildReportHtml, esc } from '../src/report/html.ts';
import { hasTrendPass, trendLocked } from '../src/billing/gating.ts';

test('times are checked and tidied', () => {
  assert.equal(normalizeTime('8:05'), '08:05');
  assert.equal(normalizeTime('24:00'), null);
  assert.equal(normalizeTime('12:60'), null);
  assert.deepEqual(sortedTimes(['20:00', '8:00', '08:00', 'x']), ['08:00', '20:00']);
});
test('medicine form checks', () => {
  assert.match(checkMedication({ name: ' ', dose: '', times: ['08:00'] })!, /name/);
  assert.match(checkMedication({ name: 'A', dose: '', times: [] })!, /time/);
  assert.equal(checkMedication({ name: 'Metformin', dose: '500 mg', times: ['08:00', '20:00'] }), null);
});
test('free plan allows two medicines, Premium many', () => {
  assert.equal(canAddMedication(1, 2), true);
  assert.equal(canAddMedication(2, 2), false);
  assert.equal(canAddMedication(10, null), true);
});
test('reminder text hides the name unless asked', () => {
  const m = { name: 'Insulin', dose: '10 units', showNameInReminder: false };
  assert.ok(!JSON.stringify(reminderText(m)).includes('Insulin'));
  assert.match(reminderText({ ...m, showNameInReminder: true }).body, /Insulin \(10 units\)/);
});
test('next dose rolls to tomorrow', () => {
  const now = new Date(2026, 0, 10, 21, 0);
  const d = nextDose(['08:00', '20:00'], now)!;
  assert.equal(d.getDate(), 11); assert.equal(d.getHours(), 8);
  assert.equal(nextDose([], now), null);
});
test('after a plan ends the oldest medicines stay active', () => {
  const meds = [{ createdAt: '2026-03' }, { createdAt: '2026-01' }, { createdAt: '2026-02' }];
  assert.deepEqual(activeMeds(meds, 2).map((m) => m.createdAt), ['2026-01', '2026-02']);
  assert.equal(activeMeds(meds, null).length, 3);
});

const DAY = 86_400_000;
const now = Date.parse('2026-06-30T12:00:00Z');
const pt = (daysAgo: number, v: number, v2: number | null = null, level: string | null = 'normal') =>
  ({ measuredAt: new Date(now - daysAgo * DAY).toISOString(), value: v, value2: v2, level });
test('weekly summary compares with last week', () => {
  const pts = [pt(1, 130, 85), pt(3, 140, 90, 'doctor'), pt(9, 120, 80), pt(10, 122, 80)];
  const w = summarizeWindow(pts, now - 7 * DAY, now + 1);
  assert.equal(w.count, 2); assert.equal(w.avg, 135); assert.equal(w.needAttention, 1);
  const lines = weekLines('Blood pressure', 'mmHg', pts, now, { second: true });
  assert.match(lines[0].text, /2 readings.*135\/88/);
  assert.match(lines[1].text, /Higher than last week/);
  assert.equal(lines[2].tone, 'care');
});
test('weekly summary with no data says so', () => {
  assert.match(weekLines('Weight', 'kg', [], now)[0].text, /No weight readings/);
});
test('report escapes everything and leaves out empty sections', () => {
  assert.equal(esc('<b>"x"&'), '&lt;b&gt;&quot;x&quot;&amp;');
  const html = buildReportHtml({
    generatedOn: '1 Jan', days: 30, medicines: ['<script>x</script>'],
    sections: [
      { title: 'Blood pressure', summary: 's', rows: [{ when: 'w', value: '120/80', status: 'Normal', context: '<img>' }] },
      { title: 'Empty', summary: '', rows: [] },
    ],
  });
  assert.ok(!html.includes('<script>') && !html.includes('<img>') && !html.includes('Empty'));
  assert.ok(html.includes('not a diagnosis'));
});
test('a watched video unlocks long charts only while the pass lasts', () => {
  const s = { rewards: { cameraCredits: 0, trendPassUntil: new Date(Date.now() + 1000).toISOString() } };
  assert.equal(hasTrendPass(s), true);
  assert.equal(hasTrendPass({ rewards: { cameraCredits: 0, trendPassUntil: new Date(Date.now() - 1000).toISOString() } }), false);
  assert.equal(trendLocked('free', 30, hasTrendPass(s)), false);
  assert.equal(trendLocked('free', 30, false), true);
  assert.equal(trendLocked('free', 7, false), false);
});

import { rewardArrived } from '../src/ads/arrived.ts';
test('a reward counts only when the server shows it', () => {
  assert.equal(rewardArrived('camera_save', { credits: 0, pass: null }, { credits: 1, pass: null }), true);
  assert.equal(rewardArrived('camera_save', { credits: 1, pass: null }, { credits: 1, pass: null }), false);
  assert.equal(rewardArrived('trend_day', { credits: 0, pass: null }, { credits: 0, pass: '2026-01-01T00:00:00Z' }), true);
  assert.equal(rewardArrived('trend_day', { credits: 0, pass: 'x' }, { credits: 0, pass: 'x' }), false);
});
