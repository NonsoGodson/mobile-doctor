// A small outbox for readings entered without a connection. Pure logic: storage and sending are passed in,
// so the rules below are tested in Node.

export interface QueuedReading {
  clientId: string; // also sent to the server, which uses it to ignore a repeat
  userId: string; // a reading is only ever uploaded to the account it was entered under
  queuedAt: string;
  reading: Record<string, unknown> & { clientId: string; measuredAt: string };
}

export interface QueueStore {
  all(): Promise<QueuedReading[]>;
  put(q: QueuedReading): Promise<void>;
  remove(clientId: string): Promise<void>;
  clear(): Promise<void>;
}

export type Verdict = 'retry' | 'drop';

export interface FlushResult {
  sent: number;
  dropped: number; // the server said these can never be saved (for example a typo like 1200 kg)
  discarded: number; // belonged to someone else who used this browser earlier
  remaining: number;
  problems: string[];
}

export interface OfflineQueue {
  enqueue(userId: string, reading: QueuedReading['reading']): Promise<void>;
  pending(userId?: string): Promise<number>;
  flush(userId: string): Promise<FlushResult>;
  clearAll(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

export function createQueue(deps: {
  store: QueueStore;
  send: (reading: QueuedReading['reading']) => Promise<void>;
  classify: (error: unknown) => Verdict;
  now?: () => Date;
}): OfflineQueue {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  let flushing: Promise<FlushResult> | null = null;

  async function run(userId: string): Promise<FlushResult> {
    const result: FlushResult = { sent: 0, dropped: 0, discarded: 0, remaining: 0, problems: [] };
    const items = (await deps.store.all()).sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));

    for (const item of items.filter((i) => i.userId !== userId)) {
      await deps.store.remove(item.clientId); // never upload one person's readings into another's account
      result.discarded++;
    }
    const mine = items.filter((i) => i.userId === userId);
    for (let i = 0; i < mine.length; i++) {
      try {
        await deps.send(mine[i].reading);
        await deps.store.remove(mine[i].clientId);
        result.sent++;
      } catch (e) {
        if (deps.classify(e) === 'drop') {
          await deps.store.remove(mine[i].clientId);
          result.dropped++;
          if (result.problems.length < 3) result.problems.push(String((e as any)?.message ?? 'A reading was rejected'));
        } else {
          result.remaining = mine.length - i; // no connection or signed out: keep the rest, in order, for next time
          break;
        }
      }
    }
    return result;
  }

  return {
    async enqueue(userId, reading) {
      await deps.store.put({ clientId: reading.clientId, userId, queuedAt: (deps.now?.() ?? new Date()).toISOString(), reading });
      emit();
    },
    async pending(userId) {
      const all = await deps.store.all();
      return userId ? all.filter((i) => i.userId === userId).length : all.length;
    },
    flush(userId) {
      if (flushing) return flushing; // an online event and a timer can arrive together
      flushing = run(userId).finally(() => {
        flushing = null;
        emit();
      });
      return flushing;
    },
    async clearAll() {
      await deps.store.clear();
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
