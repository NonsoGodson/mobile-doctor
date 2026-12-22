import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuth } from './src/store/auth';
import { useTheme } from './src/theme';
import OnboardingScreen from './src/screens/OnboardingScreen';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import LockScreen from './src/screens/LockScreen';
import HomeScreen from './src/screens/HomeScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import ForgotPasswordScreen from './src/screens/ForgotPasswordScreen';
import ResetPasswordScreen from './src/screens/ResetPasswordScreen';
import VerifyEmailScreen from './src/screens/VerifyEmailScreen';
import AddVitalScreen from './src/screens/AddVitalScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import TrendScreen from './src/screens/TrendScreen';
import RangesScreen from './src/screens/RangesScreen';
import HeartCheckScreen from './src/screens/HeartCheckScreen';
import HealthSyncScreen from './src/screens/HealthSyncScreen';
import PwaBanner from './src/components/PwaBanner';
import PaywallScreen from './src/screens/PaywallScreen';
import BreathingScreen from './src/screens/BreathingScreen';
import MedicationsScreen from './src/screens/MedicationsScreen';
import InsightsScreen from './src/screens/InsightsScreen';
import ReportScreen from './src/screens/ReportScreen';
import { initAds } from './src/ads/init';
import { initReminders } from './src/meds/reminders';
import { handleCheckoutReturn, purchases } from './src/billing/purchases';
import { useBilling } from './src/billing/store';

const Stack = createNativeStackNavigator();

export default function App() {
  const t = useTheme();
  const { status, onboarded, init } = useAuth();

  useEffect(() => {
    init();
  }, [init]);

  // Tie purchases to this account, and refresh what the server says this person has.
  const userId = useAuth((s) => s.user?.id);
  useEffect(() => {
    if (!userId) {
      purchases.reset();
      useBilling.getState().reset();
      return;
    }
    purchases.init(userId).catch(() => {});
    initAds().catch(() => {});
    initReminders().catch(() => {});
    handleCheckoutReturn().finally(() => useBilling.getState().load(true));
  }, [userId]);

  let screens: React.ReactNode;
  if (status === 'loading') {
    screens = (
      <Stack.Screen name="Splash">
        {() => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
            <ActivityIndicator size="large" color={t.primary} accessibilityLabel="Loading" />
          </View>
        )}
      </Stack.Screen>
    );
  } else if (!onboarded) {
    screens = <Stack.Screen name="Onboarding" component={OnboardingScreen} />;
  } else if (status === 'signedOut') {
    screens = (
      <>
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ headerShown: true, title: 'Reset password' }} />
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} options={{ headerShown: true, title: 'Reset password' }} />
      </>
    );
  } else if (status === 'locked') {
    screens = <Stack.Screen name="Lock" component={LockScreen} />;
  } else {
    screens = (
      <>
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ headerShown: true, title: 'Settings' }} />
        <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} options={{ headerShown: true, title: 'Verify email' }} />
        <Stack.Screen name="AddVital" component={AddVitalScreen} options={{ headerShown: true, title: 'Add reading' }} />
        <Stack.Screen name="History" component={HistoryScreen} options={{ headerShown: true, title: 'History' }} />
        <Stack.Screen name="Trend" component={TrendScreen} options={{ headerShown: true, title: 'Trend' }} />
        <Stack.Screen name="Ranges" component={RangesScreen} options={{ headerShown: true, title: 'Healthy ranges' }} />
        <Stack.Screen name="HeartCheck" component={HeartCheckScreen} options={{ headerShown: true, title: 'Heart check' }} />
        <Stack.Screen name="HealthSync" component={HealthSyncScreen} options={{ headerShown: true, title: 'Health data' }} />
        <Stack.Screen name="Breathing" component={BreathingScreen} options={{ headerShown: true, title: 'Guided breathing' }} />
        <Stack.Screen name="Medications" component={MedicationsScreen} options={{ headerShown: true, title: 'Medicine reminders' }} />
        <Stack.Screen name="Insights" component={InsightsScreen} options={{ headerShown: true, title: 'Weekly insights' }} />
        <Stack.Screen name="Report" component={ReportScreen} options={{ headerShown: true, title: 'Doctor report' }} />
        <Stack.Screen name="Paywall" component={PaywallScreen} options={{ headerShown: true, title: 'Premium' }} />
      </>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <PwaBanner />
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>{screens}</Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
