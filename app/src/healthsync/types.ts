export type HealthSourceName = 'healthkit' | 'health_connect';

/** What a platform adapter hands back: plain data, no library objects. Times are ISO strings. */
export interface RawHealth {
  steps: { start: string; end: string; count: number; source: string }[];
  sleep: { start: string; end: string; asleep: boolean }[];
  restingHr: { time: string; bpm: number }[];
  spo2: { time: string; percent: number }[];
  weight: { id: string; time: string; value: number; unit: string }[];
}

export interface ImportItem {
  type: 'steps' | 'sleep' | 'heart_rate' | 'spo2' | 'weight';
  value: number;
  unit: string;
  measuredAt: string;
  context?: 'resting';
  externalId: string;
}

export interface HealthSource {
  name: HealthSourceName;
  appName: string; // shown to the person
  isAvailable(): Promise<boolean>;
  /** May show the system permission sheet. Resolves when the person has answered it. */
  requestAccess(): Promise<void>;
  read(since: Date, until: Date): Promise<RawHealth>;
}
