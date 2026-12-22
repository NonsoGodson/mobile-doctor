export type Source = 'manual' | 'camera' | 'healthkit' | 'health_connect';

/** What a health app (Apple Health, Health Connect) may supply. Everything else must be entered or measured here. */
const IMPORTABLE = new Set(['steps', 'sleep', 'heart_rate', 'spo2', 'weight']);

/** Returns an error message, or null if the combination is fine. */
export function checkSource(type: string, source: Source, quality?: string): string | null {
  if (source === 'manual') return quality ? 'A quality rating only applies to camera readings' : null;
  if (source === 'camera') {
    if (type !== 'heart_rate' && type !== 'hrv' && type !== 'resp_rate') return 'The phone camera can only measure heart rate, HRV and breathing rate';
    return quality ? null : 'Camera readings need a quality rating';
  }
  if (quality) return 'A quality rating only applies to camera readings';
  return IMPORTABLE.has(type) ? null : 'That type of reading cannot be imported from a health app';
}
