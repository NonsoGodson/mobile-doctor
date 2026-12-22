import type { Medication } from './logic';

// Phone reminders need the phone app. The web version keeps the list but cannot ring.
export const remindersSupported = false;
export const initReminders = async (): Promise<void> => {};
export const ensureReminderPermission = async (): Promise<boolean> => false;
export const cancelReminders = async (_id: string): Promise<void> => {};
export const scheduleReminders = async (_m: Medication): Promise<void> => {};
