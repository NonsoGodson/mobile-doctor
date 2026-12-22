import React, { useEffect } from 'react';
import { Linking, Text } from 'react-native';
import { useSettings } from '../settings/store';
import { useTheme } from '../theme';
import type { Assessment } from '../vitals/types';
import { StatusBadge } from './StatusBadge';
import { Button, Card } from './ui';

export function AssessmentCard({ assessment, showCall = true }: { assessment: Assessment; showCall?: boolean }) {
  const t = useTheme();
  const { emergencyNumber, load } = useSettings();
  useEffect(() => {
    load();
  }, [load]);

  const urgent = assessment.level === 'emergency';
  return (
    <Card>
      <StatusBadge level={assessment.level} />
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 20, fontWeight: '700' }}>{assessment.title}</Text>
      <Text style={{ color: t.text, fontSize: 16, lineHeight: 24 }}>{assessment.message}</Text>
      {assessment.advice ? (
        <Text style={{ color: t.text, fontSize: 16, lineHeight: 24 }}>
          <Text style={{ fontWeight: '700' }}>What to do: </Text>
          {assessment.advice}
        </Text>
      ) : null}
      {urgent && showCall ? (
        <Button
          label={`Call emergency number (${emergencyNumber})`}
          variant="danger"
          onPress={() => Linking.openURL(`tel:${emergencyNumber}`)}
        />
      ) : null}
      {assessment.level !== 'normal' && assessment.level !== 'info' ? (
        <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
          General guidance for adults, not a diagnosis. If you feel very unwell, get help whatever the number says.
        </Text>
      ) : null}
    </Card>
  );
}
