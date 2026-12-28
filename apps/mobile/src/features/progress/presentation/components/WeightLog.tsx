import { Pressable, View } from 'react-native';

import { LineChart } from '@/components/charts/LineChart';
import { FormError } from '@/components/forms/FormError';
import { Button, ErrorState, SectionCard, Text, TextField } from '@/components/ui';
import { useTheme } from '@/theme';
import type { WeightUnit } from '@/types/api';

import { useWeightLogViewModel } from '../viewmodels/useWeightLogViewModel';

/** Today's weight, the trend, and the last few weigh-ins. */
export function WeightLog({ unit }: { unit: WeightUnit }) {
  const { spacing, colors } = useTheme();
  const { state, actions } = useWeightLogViewModel(unit);

  return (
    <SectionCard title="Weight">
      {state.trend ? (
        <LineChart color={colors.primary} {...state.trend} />
      ) : (
        <Text tone="secondary">Log your weight regularly (for example once a week, same time of day) to see a trend.</Text>
      )}
      <TextField label="Today's weight" icon="scale" value={state.text} onChangeText={actions.setText} keyboardType="decimal-pad" suffix={unit} />
      <TextField label="Note (optional)" icon="note" value={state.note} onChangeText={actions.setNote} maxLength={200} />
      <Button
        title="Log weight"
        disabled={!state.canLog} onPress={actions.log} />
      {state.loadError ? <ErrorState error={state.loadError} onRetry={actions.retry} /> : null}
      {state.recent.map((e) => (
          <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Text>
                {e.weight} · {e.date}
              </Text>
              {e.note ? (
                <Text variant="caption" tone="secondary">
                  {e.note}
                </Text>
              ) : null}
            </View>
            {e.pending ? (
              <Text variant="caption" tone="secondary">
                Waiting to sync
              </Text>
            ) : (
              <Pressable
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={`Remove weight entry ${e.weight}`}
                onPress={() => actions.remove(e.id)}>
                <Text tone="error">Remove</Text>
              </Pressable>
            )}
          </View>
        ))}
      <FormError message={state.deleteError} />
    </SectionCard>
  );
}
