// Turns raw phone/watch data into the daily readings we store. Pure, so it is tested in Node.
import type { ImportItem, RawHealth } from './types';

const DAY_MS = 86_400_000;

/** Local calendar day as YYYY-MM-DD (the person's own day, not UTC). */
export function localDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 0);
const median = (x: number[]) => {
  const s = [...x].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

interface StepRec { s: number; e: number; count: number }

/** Length of [s, e] already covered by `covered` (sorted, non-overlapping spans). */
function overlapMs(covered: { s: number; e: number }[], s: number, e: number): number {
  let total = 0;
  for (const c of covered) total += Math.max(0, Math.min(c.e, e) - Math.max(c.s, s));
  return total;
}
function mergeSpans(spans: { s: number; e: number }[]): { s: number; e: number }[] {
  const sorted = [...spans].sort((a, b) => a.s - b.s);
  const out: { s: number; e: number }[] = [];
  for (const sp of sorted) {
    const last = out[out.length - 1];
    if (last && sp.s <= last.e) last.e = Math.max(last.e, sp.e);
    else out.push({ ...sp });
  }
  return out;
}

/**
 * A phone and a watch can both count the same walk, but each also counts steps the other one missed.
 * Sources are taken biggest first. A later source only adds the part of its time that the earlier ones did not
 * already cover, so overlapping time counts once and non-overlapping time from each device is added.
 */
function mergeSources(sources: Map<string, StepRec[]>): number {
  const ordered = [...sources.values()].sort((a, b) => b.reduce((t, r) => t + r.count, 0) - a.reduce((t, r) => t + r.count, 0));
  let covered: { s: number; e: number }[] = [];
  let total = 0;
  for (const recs of ordered) {
    for (const r of recs) {
      const len = r.e - r.s;
      const fresh = len > 0 ? 1 - overlapMs(covered, r.s, r.e) / len : covered.some((c) => r.s >= c.s && r.s <= c.e) ? 0 : 1;
      total += r.count * fresh;
    }
    covered = mergeSpans([...covered, ...recs.map((r) => ({ s: r.s, e: Math.max(r.e, r.s) }))]);
  }
  return total;
}

/** Steps: one total per local day, with phone and watch de-duplicated (see mergeSources). */
export function dailySteps(raw: RawHealth['steps'], now: Date): ImportItem[] {
  const byDay = new Map<string, Map<string, StepRec[]>>();
  for (const r of raw) {
    if (!(r.count >= 0)) continue;
    const start = new Date(r.start);
    const day = localDay(start);
    const sources = byDay.get(day) ?? new Map<string, StepRec[]>();
    const list = sources.get(r.source) ?? [];
    list.push({ s: start.getTime(), e: new Date(r.end).getTime(), count: r.count });
    sources.set(r.source, list);
    byDay.set(day, sources);
  }
  const out: ImportItem[] = [];
  for (const [day, sources] of byDay) {
    const [y, m, d] = day.split('-').map(Number);
    const when = new Date(Math.min(endOfDay(new Date(y, m - 1, d)).getTime(), now.getTime()));
    out.push({
      type: 'steps', value: Math.round(mergeSources(sources)), unit: 'steps',
      measuredAt: when.toISOString(), externalId: `steps:${day}`,
    });
  }
  return out;
}

function nextNoon(d: Date): Date {
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
  return today.getTime() > d.getTime() ? today : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12, 0, 0, 0);
}

/**
 * Sleep. A night is the noon-to-noon window that ends on the wake-up day, so sleep that runs past midnight
 * counts once, for the day you woke. Overlapping records from two devices are merged, not added.
 */
export function nightlySleep(raw: RawHealth['sleep']): ImportItem[] {
  const windows = new Map<string, { s: number; e: number }[]>();
  for (const seg of raw) {
    if (!seg.asleep) continue;
    let cur = new Date(seg.start).getTime();
    const end = new Date(seg.end).getTime();
    while (cur < end) {
      const boundary = nextNoon(new Date(cur));
      const stop = Math.min(boundary.getTime(), end);
      const day = localDay(boundary);
      const list = windows.get(day) ?? [];
      list.push({ s: cur, e: stop });
      windows.set(day, list);
      cur = stop;
    }
  }
  const out: ImportItem[] = [];
  for (const [day, spans] of windows) {
    spans.sort((a, b) => a.s - b.s);
    const merged: { s: number; e: number }[] = [];
    for (const sp of spans) {
      const last = merged[merged.length - 1];
      if (last && sp.s <= last.e) last.e = Math.max(last.e, sp.e);
      else merged.push({ ...sp });
    }
    const hours = merged.reduce((t, m) => t + (m.e - m.s), 0) / 3_600_000;
    if (hours < 0.5) continue; // a short doze is not a night
    out.push({
      type: 'sleep', value: Math.round(hours * 10) / 10, unit: 'h',
      measuredAt: new Date(merged[merged.length - 1].e).toISOString(), externalId: `sleep:${day}`,
    });
  }
  return out;
}

/** One resting heart rate per day: the latest the watch recorded. */
export function dailyRestingHr(raw: RawHealth['restingHr']): ImportItem[] {
  const latest = new Map<string, { t: number; bpm: number }>();
  for (const r of raw) {
    const t = new Date(r.time).getTime();
    const day = localDay(new Date(t));
    if (!(r.bpm >= 25 && r.bpm <= 250)) continue;
    const cur = latest.get(day);
    if (!cur || t > cur.t) latest.set(day, { t, bpm: r.bpm });
  }
  return [...latest].map(([day, v]) => ({
    type: 'heart_rate' as const, value: Math.round(v.bpm), unit: 'bpm', context: 'resting' as const,
    measuredAt: new Date(v.t).toISOString(), externalId: `hr-rest:${day}`,
  }));
}

/**
 * Oxygen level. Watches take many readings, some of them glitches or sleep dips, so we keep the daily MEDIAN.
 * A few bad samples then cannot raise a false urgent alert. Readings under 70 from a wrist or phone sensor are
 * treated as artefacts. HealthKit may give a fraction (0.97) rather than 97.
 */
export function dailySpo2(raw: RawHealth['spo2']): ImportItem[] {
  const byDay = new Map<string, { t: number; v: number }[]>();
  for (const r of raw) {
    const pct = r.percent <= 1.5 ? r.percent * 100 : r.percent;
    if (!(pct >= 70 && pct <= 100)) continue;
    const t = new Date(r.time).getTime();
    const day = localDay(new Date(t));
    byDay.set(day, [...(byDay.get(day) ?? []), { t, v: pct }]);
  }
  return [...byDay].map(([day, xs]) => ({
    type: 'spo2' as const, value: Math.round(median(xs.map((x) => x.v))), unit: '%',
    measuredAt: new Date(Math.max(...xs.map((x) => x.t))).toISOString(), externalId: `spo2:${day}`,
  }));
}

const TO_KG: Record<string, number> = { kg: 1, kilograms: 1, g: 0.001, grams: 0.001, lb: 0.45359237, pounds: 0.45359237, oz: 0.0283495, ounces: 0.0283495, st: 6.35029 };

export function weightItems(raw: RawHealth['weight']): ImportItem[] {
  const out: ImportItem[] = [];
  for (const w of raw) {
    const factor = TO_KG[w.unit.toLowerCase()];
    if (!factor) continue; // unknown unit: skip rather than guess
    const kg = Math.round(w.value * factor * 10) / 10;
    if (!(kg >= 20 && kg <= 400)) continue;
    out.push({ type: 'weight', value: kg, unit: 'kg', measuredAt: new Date(w.time).toISOString(), externalId: `weight:${w.id}` });
  }
  return out;
}

export function buildImportItems(raw: RawHealth, now: Date = new Date()): ImportItem[] {
  const nowMs = now.getTime();
  return [
    ...dailySteps(raw.steps, now),
    ...nightlySleep(raw.sleep),
    ...dailyRestingHr(raw.restingHr),
    ...dailySpo2(raw.spo2),
    ...weightItems(raw.weight),
  ]
    .map((i) => (Date.parse(i.measuredAt) > nowMs ? { ...i, measuredAt: now.toISOString() } : i)) // never in the future
    .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
}

export { DAY_MS };
