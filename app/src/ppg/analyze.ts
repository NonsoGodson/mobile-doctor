// Turns a fingertip-over-camera brightness trace (PPG) into heart rate and a rough HRV.
// Pure TypeScript, no dependencies, so it runs the same in the app and in Node tests.
// This is an ESTIMATE for wellness use. It cannot detect heart rhythm problems.

export const FS = 30; // analysis sample rate (Hz)
const WARMUP_SEC = 3; // auto-exposure settles; skip the first seconds
const EDGE_SEC = 1; // filter edge effects
export const MIN_SECONDS = 15; // usable signal needed after trimming
// Signal-to-noise cut-offs, set from synthetic tests. Re-check them with real fingertip recordings.
const SNR_GOOD = 3;
const SNR_FAIR = 1.5;
// HRV needs beat timing accurate to a few milliseconds, which takes a much cleaner signal than heart rate does.
export const SNR_HRV = 5;

export type Quality = 'good' | 'fair' | 'poor';

export interface RawSample {
  t: number; // frame time in ANY unit (s, ms, µs or ns); detected automatically
  v: number; // mean red value of the frame, 0-255
}

export interface PpgResult {
  quality: Quality;
  bpm: number | null;
  hrvMs: number | null; // RMSSD; only reported when quality is good
  beats: number; // intervals kept
  snr: number; // pulse strength compared with high-frequency camera noise (higher is cleaner)
  seconds: number; // length of signal analysed
  reason: string | null; // plain-language note when the reading is not usable
  breathsPerMin: number | null; // only when at least two independent signals agree
}

/**
 * Finger-on-lens test: with the torch on, a covered camera sees mostly red and very little green.
 * These two numbers are starting points. Check them on the phones you support.
 */
export const FINGER_MIN_RED = 90;
export const FINGER_MAX_GREEN_RATIO = 0.65;
export function isFingerOn(meanR: number, meanG: number): boolean {
  return meanR >= FINGER_MIN_RED && meanG <= FINGER_MAX_GREEN_RATIO * meanR;
}

// ---- helpers ---------------------------------------------------------------

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / (x.length || 1);
const sd = (x: number[]) => {
  const m = mean(x);
  return Math.sqrt(mean(x.map((v) => (v - m) ** 2)));
};
const median = (x: number[]) => {
  if (!x.length) return NaN;
  const s = [...x].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/** Frame timestamps come in an unspecified unit. Guess it from the typical gap (about 33 per frame at 30 fps). */
export function toSeconds(ts: number[]): number[] {
  if (ts.length < 2) return ts.map(() => 0);
  const gaps: number[] = [];
  for (let i = 1; i < ts.length; i++) if (ts[i] > ts[i - 1]) gaps.push(ts[i] - ts[i - 1]);
  const g = median(gaps);
  const scale = g < 1 ? 1 : g < 1_000 ? 1e-3 : g < 1_000_000 ? 1e-6 : 1e-9;
  return ts.map((t) => (t - ts[0]) * scale);
}

function resample(t: number[], v: number[], fs: number): number[] {
  const out: number[] = [];
  const n = Math.floor((t[t.length - 1] - t[0]) * fs);
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const x = t[0] + i / fs;
    while (j < t.length - 2 && t[j + 1] < x) j++;
    const span = t[j + 1] - t[j];
    const f = span > 0 ? Math.min(Math.max((x - t[j]) / span, 0), 1) : 0;
    out.push(v[j] + (v[j + 1] - v[j]) * f);
  }
  return out;
}

interface Biquad { b: number[]; a: number[] }
function biquad(kind: 'lp' | 'hp', f0: number, fs: number, q = Math.SQRT1_2): Biquad {
  const w = (2 * Math.PI * f0) / fs;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b = kind === 'lp'
    ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2]
    : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  return { b: b.map((x) => x / a0), a: [1, (-2 * cos) / a0, (1 - alpha) / a0] };
}
function filt(x: number[], { b, a }: Biquad): number[] {
  const y: number[] = new Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const yi = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
    y[i] = yi; x2 = x1; x1 = x[i]; y2 = y1; y1 = yi;
  }
  return y;
}
/** Forward-backward filtering: no phase shift, so beat timing is not delayed. */
function filtfilt(x: number[], c: Biquad): number[] {
  const f = filt(x, c);
  return filt(f.reverse(), c).reverse();
}

/** Strongest repeating period (in samples) between 40 and 200 beats per minute, and how clear it is (0-1). */
function dominantPeriod(x: number[], fs: number): { lag: number; strength: number } {
  const n = x.length;
  const r0 = x.reduce((s, v) => s + v * v, 0) / n;
  if (r0 === 0) return { lag: 0, strength: 0 };
  const minLag = Math.ceil(fs * 0.3);
  const maxLag = Math.floor(fs * 1.5);
  const r: number[] = [];
  for (let lag = 0; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag];
    r.push(s / (n - lag) / r0);
  }
  let max = -Infinity;
  for (let l = minLag; l <= maxLag; l++) if (r[l] > r[l - 1] && r[l] >= r[l + 1]) max = Math.max(max, r[l]);
  if (!isFinite(max) || max <= 0) return { lag: 0, strength: 0 };
  // Prefer the shortest strong peak, so a double-length period is not chosen by mistake.
  for (let l = minLag; l <= maxLag; l++) {
    if (r[l] > r[l - 1] && r[l] >= r[l + 1] && r[l] >= 0.85 * max) {
      const d = r[l - 1] - 2 * r[l] + r[l + 1];
      const delta = d !== 0 ? (0.5 * (r[l - 1] - r[l + 1])) / d : 0;
      return { lag: l + delta, strength: r[l] };
    }
  }
  return { lag: 0, strength: 0 };
}

function findPeakTimes(x: number[], fs: number, minDist: number): number[] {
  const thr = 0.25 * sd(x);
  const idx: number[] = [];
  for (let i = 1; i < x.length - 1; i++) {
    if (!(x[i] > x[i - 1] && x[i] >= x[i + 1] && x[i] > thr)) continue;
    const last = idx[idx.length - 1];
    if (last !== undefined && i - last < minDist) {
      if (x[i] > x[last]) idx[idx.length - 1] = i;
    } else idx.push(i);
  }
  const ref = median(idx.map((i) => x[i]));
  return idx
    .filter((i) => x[i] >= 0.4 * ref) // drop small bumps such as the dicrotic notch
    .map((i) => {
      const d = x[i - 1] - 2 * x[i] + x[i + 1];
      const delta = d !== 0 ? (0.5 * (x[i - 1] - x[i + 1])) / d : 0;
      return (i + Math.max(-1, Math.min(1, delta))) / fs; // sub-sample time in seconds
    });
}

const poor = (reason: string, seconds = 0, snr = 0): PpgResult => ({
  quality: 'poor', bpm: null, hrvMs: null, beats: 0, snr, seconds, reason, breathsPerMin: null,
});

// ---- main ------------------------------------------------------------------

const RANK: Record<Quality, number> = { poor: 0, fair: 1, good: 2 };

/**
 * Whether a heartbeat makes the picture brighter or darker depends on the phone, so both directions
 * are tried and the cleaner result is kept.
 */
export function analyzePpg(samples: RawSample[], opts: { hrvMinSnr?: number } = {}): PpgResult {
  const a = analyzeOne(samples, opts, 1);
  const b = analyzeOne(samples, opts, -1);
  const score = (r: PpgResult) => RANK[r.quality] * 1000 + r.beats;
  return score(b) > score(a) ? b : a;
}

function analyzeOne(samples: RawSample[], opts: { hrvMinSnr?: number }, polarity: 1 | -1): PpgResult {
  // 1. Clean timestamps, then convert them to seconds.
  const ordered = samples.filter((s, i) => i === 0 || s.t > samples[i - 1].t);
  if (ordered.length < 60) return poor('Not enough camera frames were captured.');
  const t = toSeconds(ordered.map((s) => s.t));
  const rawFps = (ordered.length - 1) / t[t.length - 1];
  if (rawFps < 15) return poor('The camera was too slow to track a pulse. Close other apps and try again.');

  // 2. Even sampling, skip the warm-up, remove drift and noise.
  let x = resample(t, ordered.map((s) => s.v * polarity), FS).slice(Math.round(WARMUP_SEC * FS));
  const edge = Math.round(EDGE_SEC * FS);
  if (x.length < (MIN_SECONDS + 2 * EDGE_SEC) * FS) return poor('The recording was too short.', x.length / FS);
  const m = mean(x);
  x = x.map((v) => v - m);
  // Slow drift of the picture: breathing moves it a little. Kept before the pulse filter removes it.
  const drift = filtfilt(filtfilt(x, biquad('hp', 0.08, FS)), biquad('lp', 0.7, FS)).slice(edge, x.length - edge);
  const hf = filtfilt(x, biquad('hp', 6, FS)).slice(edge, x.length - edge); // mostly camera noise
  x = filtfilt(filtfilt(x, biquad('hp', 0.6, FS)), biquad('lp', 3.3, FS)).slice(edge, x.length - edge);
  const seconds = x.length / FS;
  const snr = Math.round((sd(x) / Math.max(sd(hf), 1e-9)) * 10) / 10;
  if (sd(x) < 1e-6) return poor('No pulse was found. Cover the camera and flash fully with your fingertip.', seconds, snr);

  // 3. How regular is the signal, and what is the rough rate?
  const { lag, strength } = dominantPeriod(x, FS);
  if (lag === 0) return poor('No steady pulse was found. Keep your finger still and try again.', seconds, snr);
  const acfBpm = (60 * FS) / lag;

  // 4. Beats and the time between them.
  const peaks = findPeakTimes(x, FS, Math.max(2, Math.round(0.6 * lag)));
  const gaps = peaks.slice(1).map((p, i) => p - peaks[i]);
  if (gaps.length < 8) return poor('Too few heartbeats were found. Keep still and try again.', seconds, snr);

  const med = median(gaps);
  const kept = gaps.map((g) => Math.abs(g - med) <= 0.25 * med && g >= 0.3 && g <= 1.5);
  const good = gaps.filter((_, i) => kept[i]);
  const ratio = good.length / gaps.length;
  const cv = sd(good) / mean(good);
  const bpm = Math.round(60 / median(good));
  const agrees = Math.abs(bpm - acfBpm) / acfBpm <= 0.1;

  // 5. Rate the reading. Steady, repeatable signals score higher.
  let quality: Quality = 'poor';
  if (agrees && good.length >= 15 && ratio >= 0.85 && strength >= 0.5 && cv <= 0.2 && snr >= SNR_GOOD) quality = 'good';
  else if (agrees && good.length >= 10 && ratio >= 0.7 && strength >= 0.35 && cv <= 0.3 && snr >= SNR_FAIR) quality = 'fair';
  if (bpm < 40 || bpm > 200) quality = 'poor';
  if (quality === 'poor') {
    return { ...poor('The pulse was too uneven to read. Rest, keep still, press lightly and try again.', seconds, snr), beats: good.length };
  }

  // 6. Rough HRV (RMSSD) from neighbouring good intervals. Camera timing is coarse, so only for very clean signals.
  let hrvMs: number | null = null;
  if (quality === 'good' && snr >= (opts.hrvMinSnr ?? SNR_HRV)) {
    const diffs: number[] = [];
    for (let i = 1; i < gaps.length; i++) if (kept[i] && kept[i - 1]) diffs.push((gaps[i] - gaps[i - 1]) * 1000);
    if (diffs.length >= 10) hrvMs = Math.round(Math.sqrt(mean(diffs.map((d) => d * d))));
  }
  // 7. Breathing rate, only from a clean signal that is long enough.
  let breathsPerMin: number | null = null;
  if (quality === 'good' && seconds >= BR_MIN_SECONDS) {
    const win = Math.max(2, Math.floor(0.6 * lag));
    const amps = peaks.map((p) => {
      const i = Math.round(p * FS);
      let lo = x[i];
      for (let k = Math.max(0, i - win); k <= i; k++) lo = Math.min(lo, x[k]);
      return x[i] - lo;
    });
    const gapT = peaks.slice(1);
    const gapV = gaps.map((g) => Math.min(Math.max(g, 0.7 * med), 1.3 * med)); // clip missed or doubled beats
    breathsPerMin = fuseBreathing([
      respSpectrum(drift, FS),
      respSpectrum(beatSeries(peaks, amps), BR_FS),
      respSpectrum(beatSeries(gapT, gapV), BR_FS),
    ]);
  }
  return { quality, bpm, hrvMs, beats: good.length, snr, seconds, reason: null, breathsPerMin };
}

// ---- Breathing rate ---------------------------------------------------------------------------------------------
// Breathing leaves three faint marks on a fingertip pulse: the picture's overall brightness drifts, each beat gets a
// little bigger or smaller, and the time between beats shortens and lengthens. Each is searched for a steady rhythm
// between 7 and 30 breaths a minute. A number is only reported when at least two of the three agree.

const BR_LO = 0.12; // Hz (7 breaths a minute)
const BR_HI = 0.5; // Hz (30 breaths a minute)
const BR_STEP = 0.004;
const BR_FS = 4; // beat-by-beat series are resampled to this rate
export const BR_MIN_SECONDS = 30;
export const BR_PROMINENCE = 8; // a clear rhythm stands out from the rest of the spectrum
export const BR_AGREE = 2; // breaths a minute

/** A series known only at beat times, spread evenly in time so it can be analysed. */
function beatSeries(times: number[], values: number[]): number[] {
  if (times.length < 8) return [];
  return resample(times, values, BR_FS);
}

/** Strongest rhythm in the breathing band, and how much it stands out. Null when the series is too short or flat. */
export function respSpectrum(series: number[], fs: number): { bpm: number; prominence: number } | null {
  const n = series.length;
  if (n < BR_MIN_SECONDS * fs * 0.8) return null;
  // Remove the average and any straight-line trend, then taper the ends.
  const mu = mean(series);
  let sxx = 0, sxy = 0;
  const tm = (n - 1) / 2;
  for (let i = 0; i < n; i++) { sxx += (i - tm) ** 2; sxy += (i - tm) * (series[i] - mu); }
  const slope = sxy / (sxx || 1);
  const x = series.map((v, i) => (v - mu - slope * (i - tm)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
  if (sd(x) < 1e-9) return null;
  let best = 0, bestF = 0, total = 0, count = 0;
  for (let f = BR_LO; f <= BR_HI + 1e-9; f += BR_STEP) {
    let re = 0, im = 0;
    const w = (2 * Math.PI * f) / fs;
    for (let i = 0; i < n; i++) { re += x[i] * Math.cos(w * i); im -= x[i] * Math.sin(w * i); }
    const p = re * re + im * im;
    total += p; count++;
    if (p > best) { best = p; bestF = f; }
  }
  const prominence = best / (total / count || 1e-12);
  return { bpm: bestF * 60, prominence };
}

/** The agreed rate (whole breaths a minute), or null when fewer than two clear signals agree. */
export function fuseBreathing(estimates: ({ bpm: number; prominence: number } | null)[]): number | null {
  const clear = estimates.filter((e): e is { bpm: number; prominence: number } => !!e && e.prominence >= BR_PROMINENCE);
  let bestGroup: typeof clear = [];
  for (const e of clear) {
    const group = clear.filter((o) => Math.abs(o.bpm - e.bpm) <= BR_AGREE);
    if (group.length > bestGroup.length) bestGroup = group;
  }
  if (bestGroup.length < 2) return null;
  const w = bestGroup.reduce((s, e) => s + e.prominence, 0);
  return Math.round(bestGroup.reduce((s, e) => s + e.bpm * e.prominence, 0) / w);
}
