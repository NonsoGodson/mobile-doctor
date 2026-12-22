import { api } from './client';
import type { ImportItem } from '../healthsync/types';
import type { Trend, Vital, VitalType } from '../vitals/types';

export interface NewVital {
  type: VitalType;
  value: number;
  value2?: number;
  unit: string;
  context?: string;
  note?: string;
  source?: 'manual' | 'camera';
  quality?: 'good' | 'fair';
  measuredAt?: string;
  clientId?: string;
}

export const vitalsApi = {
  create: (v: NewVital) => api<{ item: Vital }>('/vitals', { method: 'POST', body: v }),
  latest: () => api<{ items: Vital[] }>('/vitals/latest'),
  list: (p: { type?: VitalType; before?: string | null; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (p.type) q.set('type', p.type);
    if (p.before) q.set('before', p.before);
    q.set('limit', String(p.limit ?? 30));
    return api<{ items: Vital[]; nextBefore: string | null }>(`/vitals?${q}`);
  },
  alerts: () => api<{ items: Vital[] }>('/vitals/alerts'),
  trend: (type: VitalType, days: number) => api<Trend>(`/vitals/trend?type=${type}&days=${days}`),
  importBatch: (source: 'healthkit' | 'health_connect', items: ImportItem[]) =>
    api<{ created: number; updated: number; skipped: number; problems: string[] }>('/vitals/import', {
      method: 'POST',
      body: { source, items },
    }),
  deleteBySource: (source: 'healthkit' | 'health_connect') =>
    api<{ deleted: number }>(`/vitals/source/${source}`, { method: 'DELETE' }),
  remove: (id: string) => api(`/vitals/${id}`, { method: 'DELETE' }),
};
