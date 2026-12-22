import {
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';
import type { HealthSource, RawHealth } from './types';

/**
 * Apple Health, via @kingstinct/react-native-healthkit (v14 API). READ-ONLY: we never write to Apple Health.
 * This is the only file that depends on that library. It uses only the plain `limit` option and filters by date
 * here, because the date-filter options changed between library versions. If TypeScript flags a call below after
 * you install the library, fix it here: nothing else in the app needs to change.
 */
const STEPS = 'HKQuantityTypeIdentifierStepCount';
const RESTING_HR = 'HKQuantityTypeIdentifierRestingHeartRate';
const SPO2 = 'HKQuantityTypeIdentifierOxygenSaturation';
const BODY_MASS = 'HKQuantityTypeIdentifierBodyMass';
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis';
const LIMIT = 20_000;
// HKCategoryValueSleepAnalysis: 0 in bed, 1 asleep (unspecified), 2 awake, 3 core, 4 deep, 5 REM
const ASLEEP = new Set([1, 3, 4, 5]);

const iso = (d: unknown) => new Date(d as any).toISOString();
const within = (d: unknown, since: Date, until: Date) => {
  const t = new Date(d as any).getTime();
  return t >= since.getTime() && t <= until.getTime();
};

export const healthSource: HealthSource = {
  name: 'healthkit',
  appName: 'Apple Health',

  async isAvailable() {
    try {
      return await isHealthDataAvailable();
    } catch {
      return false;
    }
  },

  async requestAccess() {
    // iOS never says whether read access was granted (a privacy rule), so we simply ask and then read.
    await requestAuthorization({ toRead: [STEPS, RESTING_HR, SPO2, BODY_MASS, SLEEP] } as any);
  },

  async read(since, until): Promise<RawHealth> {
    const quantity = async (id: string): Promise<any[]> => {
      try {
        return ((await (queryQuantitySamples as any)(id, { limit: LIMIT })) as any[]).filter((s) => within(s.endDate ?? s.startDate, since, until));
      } catch {
        return []; // no access to this type: treat as no data
      }
    };
    const [steps, rest, spo2, mass, sleepRaw] = await Promise.all([
      quantity(STEPS),
      quantity(RESTING_HR),
      quantity(SPO2),
      quantity(BODY_MASS),
      (async (): Promise<any[]> => {
        try {
          return ((await (queryCategorySamples as any)(SLEEP, { limit: LIMIT })) as any[]).filter((s) => within(s.endDate ?? s.startDate, since, until));
        } catch {
          return [];
        }
      })(),
    ]);

    return {
      steps: steps.map((s) => ({
        start: iso(s.startDate), end: iso(s.endDate ?? s.startDate), count: Number(s.quantity),
        source: String(s.sourceRevision?.source?.bundleIdentifier ?? s.sourceRevision?.source?.name ?? 'unknown'),
      })),
      sleep: sleepRaw.map((s) => ({ start: iso(s.startDate), end: iso(s.endDate), asleep: ASLEEP.has(Number(s.value)) })),
      restingHr: rest.map((s) => ({ time: iso(s.endDate ?? s.startDate), bpm: Number(s.quantity) })),
      spo2: spo2.map((s) => ({ time: iso(s.endDate ?? s.startDate), percent: Number(s.quantity) })),
      weight: mass.map((s) => ({ id: String(s.uuid), time: iso(s.endDate ?? s.startDate), value: Number(s.quantity), unit: String(s.unit ?? 'kg') })),
    };
  },
};
