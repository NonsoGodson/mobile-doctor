import { ApiError } from '../api/client';
import { vitalsApi } from '../api/vitals';
import { createQueue, type QueuedReading, type QueueStore, type Verdict } from './core';

const DB = 'md-offline';
const STORE = 'readings';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'clientId' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

const store: QueueStore = {
  all: () => tx('readonly', (s) => s.getAll() as IDBRequest<QueuedReading[]>),
  put: async (q) => void (await tx('readwrite', (s) => s.put(q))),
  remove: async (id) => void (await tx('readwrite', (s) => s.delete(id))),
  clear: async () => void (await tx('readwrite', (s) => s.clear())),
};

// Only a problem with the reading itself is dropped. No connection, signed out, busy or server errors are retried.
function classify(e: unknown): Verdict {
  return e instanceof ApiError && [400, 404, 409, 422].includes(e.status) ? 'drop' : 'retry';
}

export const offlineQueue = createQueue({
  store,
  send: async (reading) => {
    await vitalsApi.create(reading as any);
  },
  classify,
});
