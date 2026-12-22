import { initialize, readRecords, requestPermission } from 'react-native-health-connect';
import type { HealthSource, RawHealth } from './types';

/**
 * Android Health Connect, via react-native-health-connect. READ-ONLY.
 * This is the only file that depends on that library. Errors from record types the person did not allow are
 * swallowed and treated as "no data", so a partial permission grant still works.
 */
const RECORD_TYPES = ['Steps', 'SleepSession', 'RestingHeartRate', 'OxygenSaturation', 'Weight'] as const;
const PERMISSIONS = RECORD_TYPES.map((recordType) => ({ accessType: 'read' as const, recordType }));
// Health Connect sleep stages: 2 sleeping, 4 light, 5 deep, 6 REM (1 awake, 3 out of bed, 7 awake in bed)
const ASLEEP_STAGES = new Set([2, 4, 5, 6]);
const MIN_SESSION_MS = 10 * 60_000;

async function readAll(type: string, since: Date, until: Date): Promise<any[]> {
  const out: any[] = [];
  let pageToken: string | undefined;
  try {
    for (let page = 0; page < 20; page++) {
      const res: any = await (readRecords as any)(type, {
        timeRangeFilter: { operator: 'between', startTime: since.toISOString(), endTime: until.toISOString() },
        pageSize: 5000,
        pageToken,
      });
      out.push(...(res?.records ?? []));
      pageToken = res?.pageToken;
      if (!pageToken) break;
    }
  } catch {
    /* no permission for this type, or nothing there */
  }
  return out;
}

export const healthSource: HealthSource = {
  name: 'health_connect',
  appName: 'Health Connect',

  async isAvailable() {
    try {
      return await initialize();
    } catch {
      return false;
    }
  },

  async requestAccess() {
    await requestPermission(PERMISSIONS);
  },

  async read(since, until): Promise<RawHealth> {
    const [steps, sleep, rest, spo2, weight] = await Promise.all([
      readAll('Steps', since, until),
      readAll('SleepSession', since, until),
      readAll('RestingHeartRate', since, until),
      readAll('OxygenSaturation', since, until),
      readAll('Weight', since, until),
    ]);

    const sleepSegments: RawHealth['sleep'] = [];
    for (const s of sleep) {
      if (new Date(s.endTime).getTime() - new Date(s.startTime).getTime() < MIN_SESSION_MS) continue;
      if (Array.isArray(s.stages) && s.stages.length) {
        for (const st of s.stages) sleepSegments.push({ start: st.startTime, end: st.endTime, asleep: ASLEEP_STAGES.has(Number(st.stage)) });
      } else {
        sleepSegments.push({ start: s.startTime, end: s.endTime, asleep: true }); // no stages: count the whole session
      }
    }

    return {
      steps: steps.map((s) => ({
        start: s.startTime, end: s.endTime, count: Number(s.count),
        source: String(s.metadata?.dataOrigin ?? 'unknown'),
      })),
      sleep: sleepSegments,
      restingHr: rest.map((r) => ({ time: r.time, bpm: Number(r.beatsPerMinute) })),
      spo2: spo2.map((r) => ({ time: r.time, percent: Number(r.percentage) })),
      weight: weight.map((w) => ({ id: String(w.metadata?.id ?? w.time), time: w.time, value: Number(w.weight?.value), unit: String(w.weight?.unit ?? 'kg') })),
    };
  },
};
