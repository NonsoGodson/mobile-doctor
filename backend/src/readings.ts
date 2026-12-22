// Turns one submitted reading into the canonical form we store. Pure: no database, no HTTP.

export class ReadingError extends Error {}

/**
 * Readings are stored in one canonical unit per type. Clients may submit other units; this converts.
 * Ranges only reject typing mistakes (e.g. 1200 for a weight). They are not health thresholds.
 */
export interface Spec {
  label: string;
  canonical: string;
  units: Record<string, (v: number) => number>;
  min: number;
  max: number;
  second?: { min: number; max: number };
  contexts?: string[];
}

const id = (v: number) => v;
export const SPECS: Record<string, Spec> = {
  bp: { label: 'blood pressure', canonical: 'mmHg', units: { mmHg: id }, min: 50, max: 260, second: { min: 30, max: 160 },
    contexts: ['morning', 'evening', 'after_medicine', 'other'] },
  glucose: {
    label: 'blood sugar', canonical: 'mmol/L',
    units: { 'mmol/L': id, 'mg/dL': (v) => v / 18.016 }, min: 1, max: 40,
    contexts: ['fasting', 'after_meal', 'random'],
  },
  temperature: { label: 'temperature', canonical: '°C', units: { '°C': id, '°F': (v) => ((v - 32) * 5) / 9 }, min: 30, max: 44 },
  weight: { label: 'weight', canonical: 'kg', units: { kg: id, lb: (v) => v * 0.45359237 }, min: 2, max: 400 },
  height: { label: 'height', canonical: 'cm', units: { cm: id, in: (v) => v * 2.54 }, min: 30, max: 260 },
  heart_rate: { label: 'heart rate', canonical: 'bpm', units: { bpm: id }, min: 25, max: 250, contexts: ['resting', 'after_exercise'] },
  spo2: { label: 'oxygen level', canonical: '%', units: { '%': id }, min: 50, max: 100 },
  resp_rate: { label: 'breathing rate', canonical: 'br/min', units: { 'br/min': id }, min: 4, max: 60 },
  hrv: { label: 'heart rate variability', canonical: 'ms', units: { ms: id }, min: 3, max: 300 },
  steps: { label: 'steps', canonical: 'steps', units: { steps: id }, min: 0, max: 150_000 },
  sleep: { label: 'sleep', canonical: 'h', units: { h: id, min: (v) => v / 60 }, min: 0.1, max: 24 },
};
export const TYPES = Object.keys(SPECS) as [string, ...string[]];

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ReadingInput {
  type: string;
  value: number;
  value2?: number;
  unit: string;
  context?: string;
  measuredAt?: string;
}

export interface NormalizedReading {
  type: string;
  canonical: string;
  value: number;
  value2?: number;
  context?: string;
  measuredAt: Date;
}

export function normalizeReading(input: ReadingInput, now = Date.now()): NormalizedReading {
  const spec = SPECS[input.type];
  if (!spec) throw new ReadingError('Unknown type of reading');

  const convert = spec.units[input.unit];
  if (!convert) throw new ReadingError(`Unit ${input.unit} isn't supported for ${spec.label}`);
  const wrong = new ReadingError(`That ${spec.label} looks wrong. Check the number and the unit`);

  const value = round2(convert(input.value));
  if (value < spec.min || value > spec.max) throw wrong;

  let value2: number | undefined;
  if (spec.second) {
    if (input.value2 === undefined) throw new ReadingError('Enter both the top and bottom numbers');
    value2 = round2(convert(input.value2));
    if (value2 < spec.second.min || value2 > spec.second.max || value <= value2) throw wrong;
  } else if (input.value2 !== undefined) {
    throw new ReadingError(`${spec.label} takes a single number`);
  }

  if (input.context && !spec.contexts?.includes(input.context)) throw new ReadingError('Unknown reading context');

  const measuredAt = input.measuredAt ? new Date(input.measuredAt) : new Date(now);
  if (measuredAt.getTime() > now + 5 * 60_000) throw new ReadingError("The time can't be in the future");
  if (measuredAt.getFullYear() < 2000) throw new ReadingError('That date is too far in the past');

  return { type: input.type, canonical: spec.canonical, value, value2, context: input.context, measuredAt };
}
