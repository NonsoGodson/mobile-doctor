import { create } from 'zustand';
import { KEYS, storage } from '../storage';
import type { VitalType } from './types';

type Units = Partial<Record<VitalType, string>>;

interface UnitsState {
  units: Units;
  load(): Promise<void>;
  setUnit(type: VitalType, unit: string): Promise<void>;
}

export const useUnits = create<UnitsState>((set, get) => ({
  units: {},
  async load() {
    try {
      const raw = await storage.get(KEYS.units);
      if (raw) set({ units: JSON.parse(raw) });
    } catch {
      /* ignore corrupt preference */
    }
  },
  async setUnit(type, unit) {
    const units = { ...get().units, [type]: unit };
    set({ units });
    await storage.set(KEYS.units, JSON.stringify(units));
  },
}));
