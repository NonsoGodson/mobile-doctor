import { api } from './client';

export interface RangeLimit { label: string; unit: string; min: number; max: number }
export interface SettingsData {
  ranges: Record<string, number>;
  overrides: Record<string, number>;
  defaults: Record<string, number>;
  limits: Record<string, RangeLimit>;
  emergencyNumber: string;
}

export const settingsApi = {
  get: () => api<SettingsData>('/settings'),
  save: (body: { ranges: Record<string, number>; emergencyNumber: string }) =>
    api<SettingsData>('/settings', { method: 'PUT', body }),
};
