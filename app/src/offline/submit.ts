import { isNetworkError } from '../api/client';
import { vitalsApi, type NewVital } from '../api/vitals';
import type { Vital } from '../vitals/types';
import { newId } from './id';
import { offlineQueue } from './queue';

/**
 * Saves a manual reading. If there is no connection (web app only), it is kept on this device and uploaded later.
 * The same clientId is used for the first try and any later retry, so the server never saves it twice.
 */
export async function submitReading(userId: string | undefined, r: NewVital): Promise<{ item?: Vital; queued: boolean }> {
  const clientId = newId();
  try {
    const res = await vitalsApi.create({ ...r, clientId });
    return { item: res.item, queued: false };
  } catch (e) {
    if (offlineQueue && userId && isNetworkError(e) && r.source !== 'camera') {
      // Keep the moment it was taken, not the moment it uploads.
      await offlineQueue.enqueue(userId, { ...r, clientId, measuredAt: new Date().toISOString() });
      return { queued: true };
    }
    throw e;
  }
}
