// Weekly health summary from the last 30 days of readings. Plain facts and comparisons, never a diagnosis.

export interface Point { measuredAt: string; value: number; value2: number | null; level: string | null }

export interface WeekSummary {
  count: number;
  avg: number | null;
  avg2: number | null;
  needAttention: number; // readings rated doctor or emergency
}

const DAY = 86_400_000;
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const mean = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null);

export function summarizeWindow(points: Point[], fromMs: number, toMs: number): WeekSummary {
  const w = points.filter((p) => {
    const t = Date.parse(p.measuredAt);
    return t >= fromMs && t < toMs;
  });
  const a = mean(w.map((p) => p.value));
  const b = mean(w.filter((p) => p.value2 !== null).map((p) => p.value2 as number));
  return {
    count: w.length,
    avg: a === null ? null : a,
    avg2: b === null ? null : b,
    needAttention: w.filter((p) => p.level === 'doctor' || p.level === 'emergency').length,
  };
}

export interface Line { text: string; tone: 'good' | 'neutral' | 'care' }

/**
 * `unitDecimals` rounds the averages; `diffSmall` is the change that is too small to mention.
 * Wording avoids "improved"/"worse" claims: a number going up or down is not always good or bad.
 */
export function weekLines(
  label: string,
  unit: string,
  points: Point[],
  now: number,
  opts: { decimals?: number; diffSmall?: number; second?: boolean } = {},
): Line[] {
  const dec = opts.decimals ?? 0;
  const small = opts.diffSmall ?? 2;
  const thisWeek = summarizeWindow(points, now - 7 * DAY, now + 1);
  const lastWeek = summarizeWindow(points, now - 14 * DAY, now - 7 * DAY);
  const name = label.toLowerCase();
  if (thisWeek.count === 0) {
    return [{ text: `No ${name} readings in the last 7 days.`, tone: 'neutral' }];
  }
  const fmt = (a: number | null, b: number | null) =>
    opts.second && a !== null && b !== null ? `${round(a)}/${round(b)}` : `${round(a ?? 0, dec)}`;
  const lines: Line[] = [
    {
      text: `${label}: ${thisWeek.count} reading${thisWeek.count === 1 ? '' : 's'} this week, averaging ${fmt(thisWeek.avg, thisWeek.avg2)} ${unit}.`,
      tone: 'neutral',
    },
  ];
  if (lastWeek.count > 0 && thisWeek.avg !== null && lastWeek.avg !== null) {
    const diff = thisWeek.avg - lastWeek.avg;
    if (Math.abs(diff) < small) lines.push({ text: `About the same as last week (${fmt(lastWeek.avg, lastWeek.avg2)} ${unit}).`, tone: 'neutral' });
    else lines.push({ text: `${diff > 0 ? 'Higher' : 'Lower'} than last week by about ${round(Math.abs(diff), dec)} ${unit} (last week: ${fmt(lastWeek.avg, lastWeek.avg2)}).`, tone: 'neutral' });
  }
  if (thisWeek.needAttention > 0) {
    lines.push({
      text: `${thisWeek.needAttention} of these ${thisWeek.needAttention === 1 ? 'was' : 'were'} high enough to mention to a doctor.`,
      tone: 'care',
    });
  } else {
    lines.push({ text: 'None needed attention.', tone: 'good' });
  }
  return lines;
}
