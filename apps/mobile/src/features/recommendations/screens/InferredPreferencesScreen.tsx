import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { errorMessage } from '@/services/api/errors';
import { useTheme } from '@/theme';
import type { InferredPreference } from '@/types/api';

import { useInferredPreferences, useResetPersonalisation, useSetPreferenceStatus } from '../hooks';

const STATUS_TEXT: Record<InferredPreference['status'], string> = {
  inferred: 'Guessed from your feedback',
  confirmed: 'You confirmed this',
  rejected: 'You said this is wrong, so we ignore it',
};

export function InferredPreferencesScreen() {
  const { spacing } = useTheme();
  const prefs = useInferredPreferences();
  const setStatus = useSetPreferenceStatus();
  const reset = useResetPersonalisation();
  const [error, setError] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Personalisation' }} />
      <Text tone="secondary">
        NutriQ learns from how you react to suggestions. These guesses only change the order of suggestions. They never
        override your allergies, diet or the foods you told us you dislike.
      </Text>
      {prefs.isPending ? (
        <CardSkeleton />
      ) : prefs.isError ? (
        <ErrorState error={prefs.error} onRetry={() => void prefs.refetch()} />
      ) : prefs.data.items.length === 0 ? (
        <Card>
          <Text tone="secondary">{cleared ? 'Everything was cleared.' : 'Nothing learned yet.'}</Text>
        </Card>
      ) : (
        prefs.data.items.map((p) => (
          <Card key={`${p.dimension}:${p.key}`} style={{ gap: spacing.xs }}>
            <Text variant="bodyStrong">{`You ${p.direction === 'likes' ? 'seem to like' : 'seem to avoid'} ${p.label}`}</Text>
            <Text variant="caption" tone="secondary">
              {`${STATUS_TEXT[p.status]} · based on ${p.evidence_count} ${p.evidence_count === 1 ? 'reaction' : 'reactions'}`}
            </Text>
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              {p.status !== 'confirmed' ? (
                <Button
                  title="That's right"
                  variant="secondary"
                  onPress={() => void run(() => setStatus.mutateAsync({ dimension: p.dimension, key: p.key, status: 'confirmed' }))}
                />
              ) : null}
              {p.status !== 'rejected' ? (
                <Button
                  title="That's wrong"
                  variant="ghost"
                  onPress={() => void run(() => setStatus.mutateAsync({ dimension: p.dimension, key: p.key, status: 'rejected' }))}
                />
              ) : null}
            </View>
          </Card>
        ))
      )}
      <FormError message={error} />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Start over</Text>
        <Text tone="secondary">Clears what NutriQ learned and all your reactions to suggestions. Your profile stays as it is.</Text>
        <Button
          title="Clear personalisation"
          variant="secondary"
          loading={reset.isPending}
          onPress={() =>
            void run(async () => {
              await reset.mutateAsync();
              setCleared(true);
            })
          }
        />
      </Card>
    </Screen>
  );
}
