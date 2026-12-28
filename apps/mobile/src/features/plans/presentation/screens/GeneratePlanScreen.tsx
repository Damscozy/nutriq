import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, Chip, Screen, SelectionCard, Text, TextField } from '@/components/ui';
import { useGeneratePlan } from '../queries';
import { addDaysISO, longDate, nextMonday } from '../../domain/models/plan';
import { useAssistantStatus } from '@/features/profile/presentation/queries';
import { UpgradePrompt } from '@/features/subscriptions/presentation/components/UpgradePrompt';
import { useSubscription } from '@/features/subscriptions/presentation/hooks/useSubscription';
import { upgradeTriggerFor } from '@/features/subscriptions/domain/usecases/upgradeErrors';
import { ApiError, errorMessage } from '@/core/domain/errors';
import { useIsOnline } from '@/stores/network-store';
import { useTheme } from '@/theme';
import type { PlanPeriod } from '@/types/api';
import { todayISO } from '@/utils/format';

const PERIODS: { value: PlanPeriod; title: string; description: string }[] = [
  { value: 'daily', title: 'One day', description: 'A single day of meals — quick to review.' },
  { value: 'weekly', title: 'One week', description: 'Seven days with variety across the week.' },
  { value: 'monthly', title: 'One month', description: 'A 7-day rotation repeated across the month.' },
];

export function GeneratePlanScreen() {
  const { spacing } = useTheme();
  const online = useIsOnline();
  const ai = useAssistantStatus();
  const generate = useGeneratePlan();
  const today = todayISO();
  const starts = [
    { value: today, label: 'Today' },
    { value: addDaysISO(today, 1), label: 'Tomorrow' },
    { value: nextMonday(today), label: 'Next Monday' },
  ];
  const [period, setPeriod] = useState<PlanPeriod>('weekly');
  const [start, setStart] = useState(today);
  const [notes, setNotes] = useState('');
  const aiConfigured = ai.data?.configured === true;
  const [useAI, setUseAI] = useState(false);
  const [consent, setConsent] = useState(false);
  const fieldErrors = generate.error instanceof ApiError ? generate.error.details : {};
  const sub = useSubscription();
  // Display only: the server enforces advanced_meal_plans on every request.
  const advanced = !sub.status || sub.hasEntitlement('advanced_meal_plans');
  const needsUpgrade = !advanced && (period === 'monthly' || (aiConfigured && useAI));
  const upgradeError = upgradeTriggerFor(generate.error);

  const submit = () =>
    generate.mutate(
      { period, start_date: start, notes: notes.trim() || undefined, use_ai: aiConfigured && useAI, confirmed: true },
      { onSuccess: (plan) => router.replace(`/plan/${plan.id}`) },
    );

  return (
    <Screen
      keyboard
      footer={
        <View style={{ gap: spacing.sm }}>
          {!online ? <Text tone="warning">You’re offline. Generating a plan needs an internet connection.</Text> : null}
          <Button title="Generate plan for review" disabled={!consent || !online || needsUpgrade} loading={generate.isPending} onPress={submit} />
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
          selected={period === p.value}
          onPress={() => setPeriod(p.value)}
        />
      ))}

      <Text variant="h2">Starting</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {starts.map((s) => (
          <Chip key={s.label} label={s.label} selected={start === s.value} onPress={() => setStart(s.value)} />
        ))}
      </View>
      <Text variant="caption" tone="secondary">
        {longDate(start)}
      </Text>

      <Card style={{ gap: spacing.sm }}>
        <Text variant="bodyStrong">Planner</Text>
        {aiConfigured ? (
          <>
            <SelectionCard
              title={advanced ? 'AI planner' : 'AI planner · Plus'}
              description="Uses your notes; every suggestion is checked against your restrictions."
              selected={useAI}
              onPress={() => setUseAI(true)}
            />
            <SelectionCard title="Rule-based planner" description="Deterministic planner built into NutriQ." selected={!useAI} onPress={() => setUseAI(false)} />
          </>
        ) : (
          <Text tone="secondary">
            The AI planner is not configured on this server yet, so your plan will come from NutriQ’s rule-based planner. It is labelled as such in
            the app.
          </Text>
        )}
        {aiConfigured && useAI ? (
          <TextField label="Notes for the planner (optional)" value={notes} onChangeText={setNotes} maxLength={500} multiline error={fieldErrors.notes} />
        ) : null}
      </Card>

      <SelectionCard
        multi
        title="I understand this is general guidance"
        description="Plans are estimates based on my profile, not medical advice. I’ll review each meal before activating the plan."
        selected={consent}
        onPress={() => setConsent((c) => !c)}
      />

      {needsUpgrade || upgradeError ? (
        <UpgradePrompt
          trigger="advanced_plan"
          title={period === 'monthly' ? 'Monthly plans are part of Plus' : 'The AI planner is part of Plus'}
          message="Daily and weekly plans from the rule-based planner stay free. Upgrade for monthly plans and AI-built plans."
        />
      ) : generate.error ? (
        <FormError message={fieldErrors.profile ?? fieldErrors.start_date ?? errorMessage(generate.error)} />
      ) : null}
      {fieldErrors.profile ? <Button title="Complete my profile" variant="secondary" onPress={() => router.push('/profile')} /> : null}
    </Screen>
  );
}
