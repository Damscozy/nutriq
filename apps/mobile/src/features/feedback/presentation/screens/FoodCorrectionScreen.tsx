import { router, Stack, useLocalSearchParams } from 'expo-router';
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
import type { FoodCorrectionField } from '@/types/api';

import { useSubmitFeedback } from '../queries';

const FIELDS: { field: FoodCorrectionField; label: string }[] = [
  { field: 'nutrition', label: 'Nutrition values' },
  { field: 'serving_size', label: 'Serving size' },
  { field: 'allergens', label: 'Allergens' },
  { field: 'ingredients', label: 'Ingredients' },
  { field: 'name', label: 'Name' },
  { field: 'category', label: 'Category' },
  { field: 'price', label: 'Price' },
  { field: 'image', label: 'Photo' },
  { field: 'other', label: 'Something else' },
];

/**
 * Reports a problem with a catalogue food. The report goes to the nutrition data team for review; it never
 * changes the food by itself.
 */
export function FoodCorrectionScreen() {
  const { spacing } = useTheme();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const submit = useSubmitFeedback();
  const [field, setField] = useState<FoodCorrectionField | null>(null);
  const [suggested, setSuggested] = useState('');
  const [source, setSource] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const canSend = field !== null && (suggested.trim().length > 0 || message.trim().length >= 3);

  const send = async () => {
    if (!field) return;
    setError(null);
    try {
      await submit.mutateAsync({
        kind: 'food_correction',
        food_id: id,
        message: message.trim(),
        correction: { field, suggested_value: suggested.trim(), ...(source.trim() ? { source: source.trim() } : {}) },
        screen: 'food_detail',
      });
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (sent) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Report a problem' }} />
        <Card style={{ gap: spacing.sm }} accessibilityLabel="Correction sent">
          <Text variant="h2">{"Thanks, we'll check it"}</Text>
          <Text tone="secondary">
            Our nutrition data team reviews every report against a reliable source before anything changes. You can follow it
            under Profile, Send feedback.
          </Text>
          <Button title="Back to the food" onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: 'Report a problem' }} />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">{name ?? 'This food'}</Text>
        <Text tone="secondary">What looks wrong?</Text>
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          {FIELDS.map((f) => (
            <Chip key={f.field} label={f.label} selected={field === f.field} onPress={() => setField(f.field)} />
          ))}
        </View>
        <TextField label="What should it be?" value={suggested} onChangeText={setSuggested} maxLength={500} />
        <TextField
          label="Where is that from? (optional)"
          hint="For example a food label, a recipe or a website."
          value={source}
          onChangeText={setSource}
          maxLength={300}
        />
        <TextField label="Anything else? (optional)" value={message} onChangeText={setMessage} multiline maxLength={2000} />
        <Button title="Send report" loading={submit.isPending} disabled={!canSend} onPress={() => void send()} />
        <FormError message={error} />
      </Card>
    </Screen>
  );
}
