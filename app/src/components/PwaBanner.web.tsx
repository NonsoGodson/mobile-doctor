import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
// This file only ever runs on the web, so it imports the web modules directly (the shared names are native stubs).
import { offlineQueue } from '../offline/queue.web';
import { pwa } from '../pwa/pwa.web';
import { useAuth } from '../store/auth';
import { useTheme } from '../theme';

function Bar({ text, tone, actions }: { text: string; tone: 'info' | 'warn'; actions?: { label: string; onPress: () => void }[] }) {
  const t = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 14,
        backgroundColor: tone === 'warn' ? t.warnBg : t.card, borderBottomWidth: 1, borderBottomColor: tone === 'warn' ? t.warn : t.border,
      }}
    >
      <Text style={{ flex: 1, minWidth: 200, color: t.text, fontSize: 14, lineHeight: 20 }}>{text}</Text>
      {actions?.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="button"
          onPress={a.onPress}
          style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}
        >
          <Text style={{ color: t.primary, fontSize: 15, fontWeight: '700' }}>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Web app only: update ready, offline, readings waiting to upload, and install. */
export default function PwaBanner() {
  const userId = useAuth((s) => s.user?.id);
  const [state, setState] = useState(pwa.getState());
  const [pending, setPending] = useState(0);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    pwa.start();
    setState(pwa.getState());
    return pwa.subscribe(() => setState(pwa.getState()));
  }, []);

  // Keep the "waiting to upload" count fresh, and upload when the connection is back.
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const count = () => offlineQueue.pending(userId).then((n) => alive && setPending(n)).catch(() => {});
    const flush = () => {
      if (!navigator.onLine) return;
      offlineQueue
        .flush(userId)
        .then((r) => {
          if (!alive) return;
          if (r.dropped > 0) setNote(`${r.dropped} saved reading${r.dropped === 1 ? '' : 's'} could not be saved: ${r.problems[0] ?? 'rejected'}`);
          count();
        })
        .catch(() => {});
    };
    count();
    flush();
    const unsubscribe = offlineQueue.subscribe(count);
    window.addEventListener('online', flush);
    const timer = setInterval(flush, 60_000);
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener('online', flush);
      clearInterval(timer);
    };
  }, [userId]);

  const waitingText = pending > 0 ? `${pending} reading${pending === 1 ? ' is' : 's are'} saved on this device and will upload when you reconnect.` : '';
  return (
    <View>
      {state.updateReady ? <Bar tone="info" text="A new version is ready." actions={[{ label: 'Reload', onPress: () => pwa.applyUpdate() }]} /> : null}
      {!state.online ? (
        <Bar tone="warn" text={`You are offline. You can still add readings. ${waitingText}`.trim()} />
      ) : pending > 0 ? (
        <Bar tone="info" text={`Uploading ${pending} saved reading${pending === 1 ? '' : 's'}...`} />
      ) : null}
      {note ? <Bar tone="warn" text={note} actions={[{ label: 'OK', onPress: () => setNote(null) }]} /> : null}
      {state.installable ? (
        <Bar
          tone="info"
          text="Install Mobile Doctor on this device for quicker access, even offline."
          actions={[{ label: 'Install', onPress: () => pwa.install() }, { label: 'Not now', onPress: () => pwa.dismissInstall() }]}
        />
      ) : null}
      {state.iosHint ? (
        <Bar tone="info" text="To install: tap the Share button, then Add to Home Screen." actions={[{ label: 'Got it', onPress: () => pwa.dismissInstall() }]} />
      ) : null}
    </View>
  );
}
