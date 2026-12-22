export type VitalType = 'bp' | 'glucose' | 'temperature' | 'weight' | 'height' | 'heart_rate' | 'spo2' | 'hrv' | 'resp_rate' | 'steps' | 'sleep';

export type Level = 'normal' | 'watch' | 'doctor' | 'emergency' | 'info';

export interface Assessment {
  level: Level;
  title: string;
  message: string;
  advice: string | null;
}

export interface Vital {
  id: string;
  type: VitalType;
  unit: string; // canonical unit the value is stored in
  source: string;
  measuredAt: string;
  value: number;
  value2: number | null;
  context: string | null;
  note: string | null;
  quality?: string | null; // 'good' | 'fair' for phone-camera readings
  assessment?: Assessment | null;
}

export interface UnitOption {
  unit: string;
  decimals: number;
  fromCanonical: (v: number) => number;
  toCanonical: (v: number) => number;
}

interface Meta {
  label: string;
  units: UnitOption[]; // first option is the default
  contexts?: { value: string; label: string }[];
}

const same = (v: number) => v;

export const META: Record<VitalType, Meta> = {
  bp: {
    label: 'Blood pressure',
    units: [{ unit: 'mmHg', decimals: 0, fromCanonical: same, toCanonical: same }],
    contexts: [
      { value: 'morning', label: 'Morning' },
      { value: 'evening', label: 'Evening' },
      { value: 'after_medicine', label: 'After medicine' },
      { value: 'other', label: 'Other time' },
    ],
  },
  glucose: {
    label: 'Blood sugar',
    units: [
      { unit: 'mg/dL', decimals: 0, fromCanonical: (v) => v * 18.016, toCanonical: (v) => v / 18.016 },
      { unit: 'mmol/L', decimals: 1, fromCanonical: same, toCanonical: same },
    ],
    contexts: [
      { value: 'fasting', label: 'Fasting' },
      { value: 'after_meal', label: '2 hours after a meal' },
      { value: 'random', label: 'Other time' },
    ],
  },
  temperature: {
    label: 'Temperature',
    units: [
      { unit: '°C', decimals: 1, fromCanonical: same, toCanonical: same },
      { unit: '°F', decimals: 1, fromCanonical: (v) => (v * 9) / 5 + 32, toCanonical: (v) => ((v - 32) * 5) / 9 },
    ],
  },
  weight: {
    label: 'Weight',
    units: [
      { unit: 'kg', decimals: 1, fromCanonical: same, toCanonical: same },
      { unit: 'lb', decimals: 1, fromCanonical: (v) => v / 0.45359237, toCanonical: (v) => v * 0.45359237 },
    ],
  },
  height: {
    label: 'Height',
    units: [
      { unit: 'cm', decimals: 0, fromCanonical: same, toCanonical: same },
      { unit: 'in', decimals: 1, fromCanonical: (v) => v / 2.54, toCanonical: (v) => v * 2.54 },
    ],
  },
  heart_rate: {
    label: 'Heart rate',
    units: [{ unit: 'bpm', decimals: 0, fromCanonical: same, toCanonical: same }],
    contexts: [
      { value: 'resting', label: 'Resting' },
      { value: 'after_exercise', label: 'After exercise' },
    ],
  },
  spo2: { label: 'Oxygen level', units: [{ unit: '%', decimals: 0, fromCanonical: same, toCanonical: same }] },
  resp_rate: { label: 'Breathing rate', units: [{ unit: 'br/min', decimals: 0, fromCanonical: same, toCanonical: same }] },
  hrv: { label: 'Heart rate variability', units: [{ unit: 'ms', decimals: 0, fromCanonical: same, toCanonical: same }] },
  steps: { label: 'Steps', units: [{ unit: 'steps', decimals: 0, fromCanonical: same, toCanonical: same }] },
  sleep: { label: 'Sleep', units: [{ unit: 'h', decimals: 1, fromCanonical: same, toCanonical: same }] },
};

export const TYPE_ORDER = Object.keys(META) as VitalType[];

export function pickUnit(type: VitalType, unit?: string): UnitOption {
  const units = META[type].units;
  return units.find((u) => u.unit === unit) ?? units[0];
}

export function formatVital(v: Vital, preferredUnit?: string): string {
  if (v.type === 'bp') return `${Math.round(v.value)}/${Math.round(v.value2 ?? 0)} mmHg`;
  const u = pickUnit(v.type, preferredUnit);
  return `${u.fromCanonical(v.value).toFixed(u.decimals)} ${u.unit}`;
}

export function contextLabel(type: VitalType, context: string | null): string | null {
  return META[type].contexts?.find((c) => c.value === context)?.label ?? null;
}

/** Body mass index from the latest weight (kg) and height (cm). A number only; adults 18+. */
export function bmi(weightKg?: number, heightCm?: number): number | null {
  if (!weightKg || !heightCm) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export interface TrendPoint {
  id: string;
  measuredAt: string;
  value: number;
  value2: number | null;
  context: string | null;
  level: Level | null;
}

interface Stats { min: number | null; max: number | null; avg: number | null }

export interface Trend {
  type: VitalType;
  days: number;
  points: TrendPoint[];
  summary: Stats & { count: number; second: Stats | null };
  refLines: number[];
  about: string;
  latest: Vital | null;
}

/** Where a reading came from, in words, when it was not typed in by the person. */
export function sourceLabel(source: string, quality?: string | null): string | null {
  if (source === 'camera') return `Phone camera estimate${quality === 'fair' ? ', fair signal' : ''}`;
  if (source === 'healthkit') return 'From Apple Health';
  if (source === 'health_connect') return 'From Health Connect';
  return null;
}
