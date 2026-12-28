import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { errorMessage } from '@/core/domain/errors';
import { useTheme } from '@/theme';
import type { FeedbackArea, FeedbackItem, FeedbackKind } from '@/types/api';

import { useMyFeedback, useSubmitFeedback } from '../queries';

const KINDS: { kind: Exclude<FeedbackKind, 'food_correction'>; label: string }[] = [
  { kind: 'rating', label: 'Rate the app' },
  { kind: 'issue', label: 'Report a problem' },
  { kind: 'feature_request', label: 'Suggest an idea' },
  { kind: 'comment', label: 'Other comment' },
];

const AREAS: { area: FeedbackArea; label: string }[] = [
  { area: 'general', label: 'General' },
  { area: 'meal_plans', label: 'Meal plans' },
  { area: 'foods', label: 'Foods' },
  { area: 'tracking', label: 'Logging meals' },
  { area: 'hydration', label: 'Water' },
  { area: 'progress', label: 'Progress' },
  { area: 'assistant', label: 'Assistant' },
  { area: 'subscriptions', label: 'Subscription' },
  { area: 'notifications', label: 'Reminders' },
  { area: 'account', label: 'Account' },
];

const STATUS_LABEL: Record<FeedbackItem['status'], string> = {
  new: 'Received',
  in_review: 'Being reviewed',
  resolved: 'Resolved',
  dismissed: 'Closed',
};

export function FeedbackScreen() {
  const { spacing } = useTheme();
  const submit = useSubmitFeedback();
  const mine = useMyFeedback();
  const [kind, setKind] = useState<Exclude<FeedbackKind, 'food_correction'>>('rating');
  const [rating, setRating] = useState<number | null>(null);
  const [area, setArea] = useState<FeedbackArea>('general');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const canSend = kind === 'rating' ? rating !== null : message.trim().length >= 3;

  const send = async () => {
    setError(null);
    try {
      await submit.mutateAsync({
        kind,
        area,
        message: message.trim(),
        ...(kind === 'rating' && rating !== null ? { rating } : {}),
      });
      setSent(true);
      setMessage('');
      setRating(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: 'Send feedback' }} />
      {sent ? (
        <Card style={{ gap: spacing.sm }} accessibilityLabel="Feedback sent">
          <Text variant="h2">Thank you</Text>
          <Text tone="secondary">We read every message. You can see its status below.</Text>
          <Button title="Send more feedback" variant="secondary" onPress={() => setSent(false)} />
        </Card>
      ) : (
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
            {KINDS.map((k) => (
              <Chip key={k.kind} label={k.label} selected={kind === k.kind} onPress={() => setKind(k.kind)} />
            ))}
          </View>
          {kind === 'rating' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }} accessibilityRole="radiogroup" accessibilityLabel="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <Chip key={n} label={`${n} ★`} selected={rating === n} onPress={() => setRating(n)} />
              ))}
            </View>
          ) : (
            <>
              <Text variant="bodyStrong">Which part of the app?</Text>
              <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
                {AREAS.map((a) => (
                  <Chip key={a.area} label={a.label} selected={area === a.area} onPress={() => setArea(a.area)} />
                ))}
              </View>
            </>
          )}
          <TextField
            label={kind === 'rating' ? 'Anything to add? (optional)' : 'Tell us more'}
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={2000}
            hint="Please don't include health details you don't want our team to read."
          />
          <Button title="Send" loading={submit.isPending} disabled={!canSend} onPress={() => void send()} />
          <FormError message={error} />
        </Card>
      )}

      {mine.data && mine.data.items.length > 0 ? (
        <Card style={{ gap: spacing.sm }}>
          <Text variant="h2">Your feedback</Text>
          {mine.data.items.slice(0, 10).map((f) => (
            <View key={f.id} style={{ gap: 2 }}>
              <Text variant="bodyStrong">
                {f.kind === 'rating' ? `Rating: ${f.rating} ★` : f.kind === 'food_correction' ? 'Food correction' : (KINDS.find((k) => k.kind === f.kind)?.label ?? 'Feedback')}
                {` · ${STATUS_LABEL[f.status]}`}
              </Text>
              {f.resolution_note ? <Text tone="secondary">{f.resolution_note}</Text> : null}
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
