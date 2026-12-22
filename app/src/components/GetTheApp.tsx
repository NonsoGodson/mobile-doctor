import React from 'react';
import { Linking, Text, View } from 'react-native';
import { APP_STORE_URL, PLAY_STORE_URL } from '../config';
import { isWeb } from '../isWeb';
import { Body, Button, Card } from './ui';

/** "Get the app" on the website, with a separate button for each store. Shows nothing inside the phone apps. */
export function GetTheApp() {
  if (!isWeb) return null;
  const open = (url: string) => Linking.openURL(url);
  return (
    <Card>
      <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '700' }}>Get the Mobile Doctor app</Text>
      <Body muted>The phone app can also check your heart rate with the camera, remind you about medicines and sync with your health app.</Body>
      <View style={{ gap: 8 }}>
        <Button label="Get it on Google Play" onPress={() => open(PLAY_STORE_URL)} />
        {APP_STORE_URL ? (
          <Button label="Download on the App Store" onPress={() => open(APP_STORE_URL)} />
        ) : (
          <Button label="App Store: coming soon" variant="secondary" disabled onPress={() => {}} />
        )}
      </View>
    </Card>
  );
}
