import { create } from 'zustand';
import { storage } from '../storage';
import { activeMeds, newMedId, sortedTimes, type Medication } from './logic';
import { cancelReminders, scheduleReminders } from './reminders';

// One storage entry per medicine, plus a list of their ids. Kept per account on this phone only.
const indexKey = (u: string) => `md.meds.${u}`;
const medKey = (u: string, id: string) => `md.med.${u}.${id}`;

interface State {
  userId: string | null;
  meds: Medication[];
  loaded: boolean;
  load(userId: string): Promise<void>;
  add(input: { name: string; dose: string; times: string[]; showNameInReminder: boolean }): Promise<Medication>;
  remove(id: string): Promise<void>;
  /** Rings for the oldest medicines up to `limit` (null = all) and silences the rest. */
  syncReminders(limit: number | null): Promise<void>;
}

export const useMeds = create<State>((set, get) => ({
  userId: null,
  meds: [],
  loaded: false,
  async load(userId) {
    let ids: string[] = [];
    try {
      ids = JSON.parse((await storage.get(indexKey(userId))) ?? '[]');
    } catch {
      ids = [];
    }
    const meds: Medication[] = [];
    for (const id of ids) {
      try {
        const raw = await storage.get(medKey(userId, id));
        if (raw) meds.push(JSON.parse(raw));
      } catch {
        /* skip an unreadable entry */
      }
    }
    set({ userId, meds: meds.sort((a, b) => a.createdAt.localeCompare(b.createdAt)), loaded: true });
  },
  async add(input) {
    const { userId, meds } = get();
    if (!userId) throw new Error('Not signed in');
    const med: Medication = {
      id: newMedId(), name: input.name.trim(), dose: input.dose.trim(),
      times: sortedTimes(input.times), showNameInReminder: input.showNameInReminder, createdAt: new Date().toISOString(),
    };
    await storage.set(medKey(userId, med.id), JSON.stringify(med));
    await storage.set(indexKey(userId), JSON.stringify([...meds.map((m) => m.id), med.id]));
    set({ meds: [...meds, med] });
    return med;
  },
  async remove(id) {
    const { userId, meds } = get();
    if (!userId) return;
    const left = meds.filter((m) => m.id !== id);
    await storage.set(indexKey(userId), JSON.stringify(left.map((m) => m.id)));
    await storage.remove(medKey(userId, id));
    await cancelReminders(id);
    set({ meds: left });
  },
  async syncReminders(limit) {
    const { meds } = get();
    const on = new Set(activeMeds(meds, limit).map((m) => m.id));
    for (const m of meds) {
      if (on.has(m.id)) await scheduleReminders(m);
      else await cancelReminders(m.id);
    }
  },
}));
