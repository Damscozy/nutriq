import { Stack } from 'expo-router';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, Chip, Screen, SelectionCard, Text, TextField, Wrap } from '@/components/ui';
import { UpgradePrompt } from '@/features/subscriptions/presentation/components/UpgradePrompt';
import { useTheme } from '@/theme';
import type { PlanPeriod } from '@/types/api';
import { longDate } from '@/utils/dates';

import { useGeneratePlanViewModel } from '../viewmodels/useGeneratePlanViewModel';

const PERIODS: { value: PlanPeriod; title: string; description: string }[] = [
  { value: 'daily', title: 'One day', description: 'A single day of meals — quick to review.' },
  { value: 'weekly', title: 'One week', description: 'Seven days with variety across the week.' },
  { value: 'monthly', title: 'One month', description: 'A 7-day rotation repeated across the month.' },
];

export function GeneratePlanScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useGeneratePlanViewModel();
  const { advanced, aiConfigured } = state;

  return (
    <Screen
      keyboard
      footer={
        <View style={{ gap: spacing.sm }}>
          {!state.online ? <Text tone="warning">You’re offline. Generating a plan needs an internet connection.</Text> : null}
          <Button title="Generate plan for review" disabled={!state.canSubmit} loading={state.generating} onPress={actions.submit} />
        </View>
      }>
      <Stack.Screen options={{ headerShown: true, title: 'New meal plan' }} />
      <Text variant="h1" accessibilityRole="header">
        Create a meal plan
      </Text>
      <Text tone="secondary">
        We build meals only from catalogue foods that fit your diet, allergies, intolerances, exclusions and budget. Nothing becomes active until you
        review and accept every meal.
      </Text>

      <Text variant="h2">How long?</Text>
      {PERIODS.map((p) => (
        <SelectionCard
          key={p.value}
          title={!advanced && p.value === 'monthly' ? `${p.title} · Plus` : p.title}
          description={p.description}
          selected={state.period === p.value}
          onPress={() => actions.setPeriod(p.value)}
        />
      ))}

      <Text variant="h2">Starting</Text>
      <Wrap gap="sm">
        {state.starts.map((s) => (
          <Chip key={s.label} label={s.label} selected={state.start === s.value} onPress={() => actions.setStart(s.value)} />
        ))}
      </Wrap>
      <Text variant="caption" tone="secondary">
        {longDate(state.start)}
      </Text>

      <Card style={{ gap: spacing.sm }}>
        <Text variant="bodyStrong">Planner</Text>
        {aiConfigured ? (
          <>
            <SelectionCard
              title={advanced ? 'AI planner' : 'AI planner · Plus'}
              description="Uses your notes; every suggestion is checked against your restrictions."
              selected={state.useAI}
              onPress={() => actions.setUseAI(true)}
            />
            <SelectionCard title="Rule-based planner" description="Deterministic planner built into NutriQ." selected={!state.useAI} onPress={() => actions.setUseAI(false)} />
          </>
        ) : (
          <Text tone="secondary">
            The AI planner is not configured on this server yet, so your plan will come from NutriQ’s rule-based planner. It is labelled as such in
            the app.
          </Text>
        )}
        {state.useAI ? (
          <TextField label="Notes for the planner (optional)" value={state.notes} onChangeText={actions.setNotes} maxLength={500} multiline error={state.notesError} />
        ) : null}
      </Card>

      <SelectionCard
        multi
        title="I understand this is general guidance"
        description="Plans are estimates based on my profile, not medical advice. I’ll review each meal before activating the plan."
        selected={state.consent}
        onPress={actions.toggleConsent}
      />

      {state.showUpgrade ? (
        <UpgradePrompt
          trigger="advanced_plan"
          title={state.period === 'monthly' ? 'Monthly plans are part of Plus' : 'The AI planner is part of Plus'}
          message="Daily and weekly plans from the rule-based planner stay free. Upgrade for monthly plans and AI-built plans."
        />
      ) : (
        <FormError message={state.error} />
      )}
      {state.profileIncomplete ? <Button title="Complete my profile" variant="secondary" onPress={actions.completeProfile} /> : null}
    </Screen>
  );
}
