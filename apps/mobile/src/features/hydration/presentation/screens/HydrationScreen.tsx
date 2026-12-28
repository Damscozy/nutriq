import { Stack } from 'expo-router';
import { Pressable, View } from 'react-native';

import { BarChart } from '@/components/charts/BarChart';
import { FormError } from '@/components/forms/FormError';
import { Button, ButtonRow, CardSkeleton, Chip, ErrorState, Screen, SectionCard, Text, TextField, Wrap } from '@/components/ui';
import { useTheme } from '@/theme';

import { WaterCard } from '../components/WaterCard';
import { useHydrationViewModel } from '../viewmodels/useHydrationViewModel';

const AMOUNTS = [150, 250, 330, 500, 750];

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function HydrationScreen() {
  const { spacing, colors } = useTheme();
  const { state, actions } = useHydrationViewModel();
  const { day, suggestion } = state;

  return (
    <Screen keyboard>
      <Stack.Screen options={{ headerShown: true, title: 'Water' }} />
      {state.loading ? (
        <CardSkeleton />
      ) : day ? (
        <WaterCard date={state.date} totalMl={day.total_ml} targetMl={day.target_ml} />
      ) : (
        <ErrorState error={state.error} onRetry={actions.retry} />
      )}

      <SectionCard title="Log another amount">
        <Wrap>
          {AMOUNTS.map((ml) => (
            <Chip key={ml} label={`${ml} ml`} onPress={() => actions.logQuick(ml)} />
          ))}
        </Wrap>
        <TextField label="Custom amount" value={state.amount} onChangeText={actions.setAmount} keyboardType="number-pad" suffix="ml" hint="Between 10 and 3000 ml" />
        <Button
          title="Log water"
          variant="secondary"
          disabled={!state.canLog}
          onPress={actions.logAmount}
        />
      </SectionCard>

      {day && day.entries.length > 0 ? (
        <SectionCard title="Today">
          {day.entries.map((e) => (
            <View key={e.id} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: spacing.sm, paddingVertical: spacing.xs }}>
              <Text>
                {e.amount_ml} ml at {time(e.logged_at)}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${e.amount_ml} millilitres logged at ${time(e.logged_at)}`}
                hitSlop={12}
                onPress={() => actions.removeEntry(e.id)}>
                <Text tone="error">Remove</Text>
              </Pressable>
            </View>
          ))}
          <FormError message={state.deleteError} />
        </SectionCard>
      ) : null}

      {state.week ? (
        <SectionCard title="Last 7 days">
          <BarChart
            color={colors.water}
            format={(v) => `${Math.round(v)} ml`}
            bars={state.week}
          />
        </SectionCard>
      ) : null}

      <SectionCard title="Daily goal">
        {suggestion ? (
          <>
            <Text>Suggested for you: {(suggestion.recommended_ml / 1000).toFixed(1)} litres a day.</Text>
            {suggestion.rationale.map((r) => (
              <Text key={r} variant="caption" tone="secondary">
                • {r}
              </Text>
            ))}
            <Text variant="caption" tone="secondary">
              {suggestion.disclaimer}
            </Text>
          </>
        ) : state.suggestionError ? (
          <Text tone="secondary">{state.suggestionError}</Text>
        ) : null}
        <TextField
          label="Your goal"
          value={state.goal}
          onChangeText={actions.setGoal}
          keyboardType="number-pad"
          suffix="ml"
          placeholder={day ? String(day.target_ml) : undefined}
          hint="Between 500 and 6000 ml"
        />
        <FormError message={state.goalError} />
        <ButtonRow>
          {suggestion ? <Button title="Use suggestion" variant="ghost" loading={state.savingGoal} onPress={actions.acceptSuggestion} /> : null}
          <Button
            title="Save goal"
            disabled={!state.canSaveGoal}
            loading={state.savingGoal}
            onPress={actions.saveGoal}
          />
        </ButtonRow>
      </SectionCard>
    </Screen>
  );
}
