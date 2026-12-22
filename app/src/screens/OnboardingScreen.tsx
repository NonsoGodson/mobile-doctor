import React from 'react';
import { Body, Button, Disclaimer, H1, Screen } from '../components/ui';
import { useAuth } from '../store/auth';

export default function OnboardingScreen() {
  const complete = useAuth((s) => s.completeOnboarding);
  return (
    <Screen>
      <H1>Welcome to Mobile Doctor</H1>
      <Body>
        Track your heart rate, vitals and sleep in one place, spot changes early, and know when to
        talk to a doctor.
      </Body>
      <Disclaimer />
      <Body muted>
        Your phone's fingerprint or face unlock protects access to the app. It is not used to
        measure your health.
      </Body>
      <Button label="I understand, continue" onPress={complete} />
    </Screen>
  );
}
