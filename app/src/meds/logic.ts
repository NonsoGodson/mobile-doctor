// Medicine reminders: the rules, with nothing here that touches the phone, so they can be tested.

export interface Medication {
  id: string;
  name: string;
  dose: string; // free text such as "500 mg" or "1 tablet"
  times: string[]; // "HH:MM", 24 hour, sorted
  showNameInReminder: boolean; // off by default: a lock screen can be seen by others
  createdAt: string;
}

export const MAX_MEDS = 30; // a sanity cap, not a plan limit
export const PRESET_TIMES = [
  { label: 'Morning', time: '08:00' },
  { label: 'Afternoon', time: '14:00' },
  { label: 'Evening', time: '20:00' },
  { label: 'Bedtime', time: '22:00' },
] as const;

export function parseTime(t: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

export const normalizeTime = (t: string): string | null => {
  const p = parseTime(t);
  return p ? `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}` : null;
};

export function sortedTimes(times: string[]): string[] {
  const ok = times.map(normalizeTime).filter((t): t is string => t !== null);
  return [...new Set(ok)].sort();
}

/** An error message in plain words, or null when the medicine can be saved. */
export function checkMedication(input: { name: string; dose: string; times: string[] }): string | null {
  if (!input.name.trim()) return 'Enter the name of the medicine.';
  if (input.name.trim().length > 60) return 'The name is too long.';
  if (input.dose.trim().length > 40) return 'The dose is too long.';
  if (sortedTimes(input.times).length === 0) return 'Pick at least one time of day.';
  if (sortedTimes(input.times).length > 6) return 'Six reminders a day is the most for one medicine.';
  return null;
}

/** Whether another medicine can be added. `limit` is null for Premium. */
export function canAddMedication(count: number, limit: number | null): boolean {
  return count < MAX_MEDS && (limit === null || count < limit);
}

/** Text of a reminder. Generic unless the person chose to show the name. */
export function reminderText(m: Pick<Medication, 'name' | 'dose' | 'showNameInReminder'>): { title: string; body: string } {
  return m.showNameInReminder
    ? { title: 'Medicine reminder', body: `Time for ${m.name.trim()}${m.dose.trim() ? ` (${m.dose.trim()})` : ''}.` }
    : { title: 'Mobile Doctor', body: 'It is time for your medicine.' };
}

/** The next reminder time on or after `now`, or null if the medicine has none. */
export function nextDose(times: string[], now: Date): Date | null {
  let best: Date | null = null;
  for (const t of sortedTimes(times)) {
    const p = parseTime(t)!;
    const d = new Date(now);
    d.setHours(p.hour, p.minute, 0, 0);
    if (d < now) d.setDate(d.getDate() + 1);
    if (!best || d < best) best = d;
  }
  return best;
}

export const newMedId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Which medicines to keep when a plan ends: the oldest ones, up to the free limit, stay active. */
export function activeMeds<T extends Pick<Medication, 'createdAt'>>(meds: T[], limit: number | null): T[] {
  const byAge = [...meds].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return limit === null ? byAge : byAge.slice(0, limit);
}
