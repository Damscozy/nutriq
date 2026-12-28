import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Screen, SelectionCard, Text, TextField } from '@/components/ui';
import { Appear, Title } from '@/components/ui/motion';
import { Scene } from '@/components/ui/Scene';
import { BackButton, StepDashes } from '@/components/ui/StepHeader';
import type { StickerName } from '@/components/ui/Sticker';
import { UpgradePrompt } from '@/features/subscriptions/presentation/components/UpgradePrompt';
import { useTheme, type FieldName } from '@/theme';
import type { PlanPeriod } from '@/types/api';
import { longDate } from '@/utils/dates';

import { useGeneratePlanViewModel } from '../viewmodels/useGeneratePlanViewModel';

const PERIODS: { value: PlanPeriod; title: string; description: string }[] = [
  { value: 'daily', title: 'One day', description: 'A single day of meals, quick to review.' },
  { value: 'weekly', title: 'One week', description: 'Seven days with variety across the week.' },
  { value: 'monthly', title: 'One month', description: 'A 7-day rotation repeated across the month.' },
];

const STEPS: { title: string; intro: string; field: FieldName; left: StickerName; right: StickerName; says: string }[] = [
  { title: 'How long a plan?', intro: 'You review every meal before it goes live.', field: 'leaf', left: 'rice', right: 'calendar', says: 'How many days?' },
  { title: 'When do we start?', intro: 'Pick the first day of your plan.', field: 'sky', left: 'clock', right: 'pot', says: 'What day?' },
  { title: 'Ready to cook it up?', intro: 'Only foods that fit your diet, allergies, exclusions and budget.', field: 'yolk', left: 'egg', right: 'check', says: 'Almost there' },
];

export function GeneratePlanScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useGeneratePlanViewModel();
  const { advanced, aiConfigured, step } = state;
  const { title, intro, field, left, right, says } = STEPS[step - 1]!;
  const last = step === STEPS.length;

  return (
    <Screen
      keyboard
      field={field}
      page={step}
      top={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 }}>
          <BackButton onPress={actions.back} />
          <StepDashes step={step} total={STEPS.length} />
        </View>
      }
      stage={
        <View style={{ gap: spacing.sm }}>
          <Title align="center">{title}</Title>
          <Text align="center">{intro}</Text>
          <Scene left={left} right={right} says={says} reactTo={state.answers} />
        </View>
      }
      footer={
        <>
          {last && !state.online ? <Text tone="warning">You’re offline. Generating a plan needs an internet connection.</Text> : null}
          {last ? (
            <Button title="Generate plan for review" disabled={!state.canSubmit} loading={state.generating} onPress={actions.submit} />
          ) : (
            <Button title="Continue" onPress={actions.next} />
          )}
        </>
      }>
      <Appear key={step} order={2} style={{ gap: spacing.lg }}>
        {step === 1 ? (
          PERIODS.map((p) => (
            <SelectionCard
              key={p.value}
              title={!advanced && p.value === 'monthly' ? `${p.title} · Plus` : p.title}
              description={p.description}
              selected={state.period === p.value}
              onPress={() => actions.setPeriod(p.value)}
            />
          ))
        ) : step === 2 ? (
          state.starts.map((s) => (
            <SelectionCard key={s.label} title={s.label} description={longDate(s.value)} selected={state.start === s.value} onPress={() => actions.setStart(s.value)} />
          ))
        ) : (
          <>
            {aiConfigured ? (
              <>
                <SelectionCard
                  title={advanced ? 'AI planner' : 'AI planner · Plus'}
                  description="Uses your notes. Every suggestion is checked against your restrictions."
                  selected={state.useAI}
                  onPress={() => actions.setUseAI(true)}
                />
                <SelectionCard title="Rule-based planner" description="The planner built into NutriQ." selected={!state.useAI} onPress={() => actions.setUseAI(false)} />
              </>
            ) : (
              <Text tone="secondary">
                The AI planner is not configured on this server yet, so your plan will come from NutriQ’s rule-based planner. It is labelled as such in
                the app.
              </Text>
            )}
            {state.useAI ? (
              <TextField label="Notes for the planner (optional)" icon="note" value={state.notes} onChangeText={actions.setNotes} maxLength={500} multiline error={state.notesError} />
            ) : null}
            <SelectionCard
              multi
              title="I understand this is general guidance"
              description="Plans are estimates based on my profile, not medical advice. I’ll review each meal before activating the plan."
              selected={state.consent}
              onPress={actions.toggleConsent}
            />
          </>
        )}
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
      </Appear>
    </Screen>
  );
}
