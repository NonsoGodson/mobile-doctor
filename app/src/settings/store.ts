import { create } from 'zustand';
import { settingsApi, SettingsData } from '../api/settings';

interface State {
  data: SettingsData | null;
  emergencyNumber: string;
  load(force?: boolean): Promise<void>;
  set(data: SettingsData): void;
}

export const useSettings = create<State>((set, get) => ({
  data: null,
  emergencyNumber: '112',
  async load(force = false) {
    if (get().data && !force) return;
    try {
      const data = await settingsApi.get();
      set({ data, emergencyNumber: data.emergencyNumber });
    } catch {
      /* keep the default number if offline */
    }
  },
  set: (data) => set({ data, emergencyNumber: data.emergencyNumber }),
}));
