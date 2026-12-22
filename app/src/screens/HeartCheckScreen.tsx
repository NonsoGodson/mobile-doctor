import React from 'react';
import { Body, Button, Card, H1, Screen } from '../components/ui';

// Web and any platform without the camera module. The phone version is HeartCheckScreen.native.tsx.
export default function HeartCheckScreen({ navigation }: any) {
  return (
    <Screen>
      <H1>Heart check</H1>
      <Card>
        <Body>The heart check uses your phone camera and flash, so it only works in the Mobile Doctor app on Android or iPhone.</Body>
        <Body muted>You can still add a heart rate by hand, or from a watch, in the app or on the web.</Body>
      </Card>
      <Button label="Add a reading by hand" onPress={() => navigation.navigate('AddVital', { type: 'heart_rate' })} />
      <Button label="Back" variant="secondary" onPress={() => navigation.goBack()} />
    </Screen>
  );
}
