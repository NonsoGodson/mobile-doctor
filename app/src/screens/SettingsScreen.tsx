import React, { useState } from 'react';
import { Alert, Platform, Share, Switch, Text, View } from 'react-native';
import { api } from '../api/client';
import { biometricsAvailable } from '../biometrics';
import { Body, Button, Card, ErrorText, H1, Input, Screen } from '../components/ui';
import { confirmAction } from '../components/confirm';
import { offlineQueue } from '../offline/queue';
import { useAuth } from '../store/auth';
import { useTheme } from '../theme';

export default function SettingsScreen({ navigation }: any) {
  const t = useTheme();
  const { biometricEnabled, setBiometric, logout, deleteAccount } = useAuth();
  const userId = useAuth((s) => s.user?.id);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');

  async function toggleBiometric(next: boolean) {
    setError(null);
    if (next && !(await biometricsAvailable())) {
      return setError('Set up a fingerprint or face unlock in your phone settings first. Biometric unlock is not available in web browsers.');
    }
    if (!(await setBiometric(next))) setError('Biometric unlock was not turned on.');
  }

  async function signOut() {
    const waiting = (await offlineQueue?.pending(userId).catch(() => 0)) ?? 0;
    if (waiting > 0 && !(await confirmAction('Sign out?', `${waiting} reading${waiting === 1 ? '' : 's'} saved on this device ${waiting === 1 ? 'has' : 'have'} not uploaded yet. Signing out deletes ${waiting === 1 ? 'it' : 'them'}.`, 'Sign out and delete'))) return;
    await logout();
  }

  async function exportData() {
    setError(null);
    try {
      const data = await api('/me/export');
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'mobile-doctor-export.json';
        a.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ message: json, title: 'Mobile Doctor data export' });
      }
    } catch (e: any) {
      setError(e?.message ?? 'Could not export your data');
    }
  }

  async function confirmDelete() {
    setError(null);
    try {
      await deleteAccount(password);
    } catch (e: any) {
      setError(e?.message ?? 'Could not delete your account');
    }
  }

  function askDelete() {
    if (Platform.OS === 'web') return setConfirming(true);
    Alert.alert('Delete account?', "This permanently erases your account and all health data. It can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', style: 'destructive', onPress: () => setConfirming(true) },
    ]);
  }

  return (
    <Screen>
      <H1>Settings and privacy</H1>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, fontSize: 16, color: t.text }}>Unlock with fingerprint or face</Text>
          <Switch
            accessibilityLabel="Unlock with fingerprint or face"
            value={biometricEnabled}
            onValueChange={toggleBiometric}
            trackColor={{ true: t.primary }}
          />
        </View>
        <Body muted>Protects the app on this device. It does not scan or measure your body.</Body>
      </Card>
      <Button label="Subscription" variant="secondary" onPress={() => navigation.navigate('Paywall')} />
      <Button label="Healthy ranges and emergency number" variant="secondary" onPress={() => navigation.navigate('Ranges')} />
      <Button label="Connect Apple Health or Health Connect" variant="secondary" onPress={() => navigation.navigate('HealthSync')} />
      <Button label="Export my data" variant="secondary" onPress={exportData} />
      <Button label="Sign out" variant="secondary" onPress={signOut} />
      <ErrorText>{error}</ErrorText>

      {confirming ? (
        <Card>
          <Body>Enter your password to permanently delete your account and all data.</Body>
          <Body muted>Deleting your account does not cancel a subscription bought through the App Store, Google Play or the web. Cancel it there first, or you may keep being charged.</Body>
          <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry />
          <Button label="Delete my account" variant="danger" onPress={confirmDelete} disabled={!password} />
          <Button label="Cancel" variant="secondary" onPress={() => { setConfirming(false); setPassword(''); }} />
        </Card>
      ) : (
        <Button label="Delete my account" variant="danger" onPress={askDelete} />
      )}
    </Screen>
  );
}
