import type { OfflineQueue } from './core';

// Native app: no offline outbox yet. The web version is queue.web.ts.
export const offlineQueue: OfflineQueue | null = null;
