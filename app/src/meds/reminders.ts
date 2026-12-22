// Daily reminders on the phone itself. Nothing about your medicines is sent to our server.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { parseTime, reminderText, sortedTimes, type Medication } from './logic';

const CHANNEL = 'medicines';
export const remindersSupported = true;

export async function initReminders(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Medicine reminders',
      importance: Notifications.AndroidImportance.HIGH,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
}

export async function ensureReminderPermission(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function cancelReminders(id: string): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => n.identifier.startsWith(`med.${id}.`)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

/** Replaces any earlier reminders for this medicine with its current times. */
export async function scheduleReminders(m: Medication): Promise<void> {
  await cancelReminders(m.id);
  const { title, body } = reminderText(m);
  for (const time of sortedTimes(m.times)) {
    const p = parseTime(time)!;
    await Notifications.scheduleNotificationAsync({
      identifier: `med.${m.id}.${time}`,
      content: { title, body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: p.hour, minute: p.minute, channelId: CHANNEL },
    });
  }
}
