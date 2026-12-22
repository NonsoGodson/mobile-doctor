import { vitalsApi } from '../api/vitals';
import { KEYS, storage } from '../storage';
import { healthSource } from './source';
import { buildImportItems } from './transform';

const FIRST_SYNC_DAYS = 30; // Health Connect only allows about 30 days back by default
const LATER_SYNC_DAYS = 7; // catches late-arriving watch data and edits
const AUTO_SYNC_AFTER_MS = 30 * 60_000;
const CHUNK = 100;

export interface SyncSummary { found: number; created: number; updated: number; skipped: number }

export const syncAvailable = () => healthSource !== null;
export const syncAppName = () => healthSource?.appName ?? '';

export async function isSyncOn(): Promise<boolean> {
  return (await storage.get(KEYS.syncOn)) === '1';
}
export async function lastSyncAt(): Promise<Date | null> {
  const v = await storage.get(KEYS.syncAt);
  return v ? new Date(v) : null;
}

/** Reads from the health app, turns it into daily readings, and sends them in batches. */
export async function syncNow(): Promise<SyncSummary> {
  if (!healthSource) throw new Error('Health data is only available in the phone app');
  const last = await lastSyncAt();
  const now = new Date();
  const days = last ? LATER_SYNC_DAYS : FIRST_SYNC_DAYS;
  const since = new Date(now.getTime() - days * 86_400_000);

  const items = buildImportItems(await healthSource.read(since, now), now);
  const total: SyncSummary = { found: items.length, created: 0, updated: 0, skipped: 0 };
  for (let i = 0; i < items.length; i += CHUNK) {
    const r = await vitalsApi.importBatch(healthSource.name, items.slice(i, i + CHUNK));
    total.created += r.created;
    total.updated += r.updated;
    total.skipped += r.skipped;
  }
  await storage.set(KEYS.syncAt, now.toISOString()); // only after every batch went through
  return total;
}

export type ConnectResult =
  | { ok: true; summary: SyncSummary }
  | { ok: false; reason: 'unavailable' | 'failed'; message: string };

export async function connect(): Promise<ConnectResult> {
  if (!healthSource) return { ok: false, reason: 'unavailable', message: 'Health data is only available in the phone app.' };
  if (!(await healthSource.isAvailable())) {
    return { ok: false, reason: 'unavailable', message: `${healthSource.appName} is not available on this phone.` };
  }
  try {
    await healthSource.requestAccess();
    await storage.set(KEYS.syncOn, '1');
    return { ok: true, summary: await syncNow() };
  } catch (e: any) {
    return { ok: false, reason: 'failed', message: e?.message ?? 'Could not read your health data' };
  }
}

export async function disconnect(deleteImported: boolean): Promise<number> {
  await storage.remove(KEYS.syncOn);
  await storage.remove(KEYS.syncAt);
  if (deleteImported && healthSource) return (await vitalsApi.deleteBySource(healthSource.name)).deleted;
  return 0;
}

/** Called when the Home screen opens. Quietly syncs if it is on and has not run for a while. Never throws. */
export async function autoSyncIfDue(): Promise<boolean> {
  try {
    if (!healthSource || !(await isSyncOn())) return false;
    const last = await lastSyncAt();
    if (last && Date.now() - last.getTime() < AUTO_SYNC_AFTER_MS) return false;
    await syncNow();
    return true;
  } catch {
    return false;
  }
}
