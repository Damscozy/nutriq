import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Appear, Confetti, Title } from '@/components/ui/motion';
import { Scene } from '@/components/ui/Scene';
import { Screen } from '@/components/ui/Screen';
import type { StickerName } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { AuthLoading } from '@/features/auth/presentation/components/AuthLoading';
import { useTheme, type FieldName } from '@/theme';

import type { OnboardingAnswers } from '../../domain/models/onboarding';
import { BackButton, OnboardingProgress } from '../components/chrome';
import { PlanSummary } from '../components/PlanSummary';
import { Review } from '../components/Review';
import {
  ActivitySection,
  AllergiesSection,
  BudgetSection,
  FoodPreferencesSection,
  GoalsSection,
  MealRoutineSection,
  MeasurementsSection,
  PersonalSection,
  RestrictionsSection,
} from '../components/sections';
import { useOnboardingViewModel, type OnboardingViewModel } from '../viewmodels/useOnboardingViewModel';

const HEADINGS: Record<number, { title: string; intro: string }> = {
  1: {
    title: 'A little about you',
    intro: 'The basics, so suggestions fit you. Only your name is required.',
  },
  2: {
    title: 'Your measurements',
    intro: 'Optional, but they make energy estimates more accurate.',
  },
  3: {
    title: 'What’s your goal?',
    intro: 'Choose one main goal. You can change it at any time.',
  },
  4: {
    title: 'How active are you day to day?',
    intro: 'Think about a typical week, including work and getting around.',
  },
  5: {
    title: 'Foods you enjoy',
    intro: 'We use these to suggest meals you will actually want to eat.',
  },
  6: {
    title: 'Restrictions and allergies',
    intro:
      'Restrictions are how you choose to eat. Allergies are kept separately as safety rules.',
  },
  7: {
    title: 'Your meal routine',
    intro: 'When you usually eat, so reminders and plans fit your day.',
  },
  8: {
    title: 'Your food budget',
    intro: 'Optional. We favour affordable local foods that fit it.',
  },
  9: {
    title: 'Check your profile',
    intro: 'Make sure everything looks right. Tap Edit to change a section.',
  },
};

function StepBody({ answers, state, actions }: OnboardingViewModel & { answers: OnboardingAnswers }) {
  const { step, errors, unsynced, rejected } = state;
  const { update, goTo } = actions;
  const { spacing } = useTheme();
  switch (step) {
    case 1:
      return (
        <PersonalSection
          value={answers.personal}
          onChange={(p) => update('personal', p)}
          errors={errors}
        />
      );
    case 2:
      return (
        <MeasurementsSection
          value={answers.measurements}
          onChange={(p) => update('measurements', p)}
          errors={errors}
          units={{
            weight: answers.personal.weight_unit,
            height: answers.personal.height_unit,
          }}
        />
      );
    case 3:
      return (
        <GoalsSection
          value={answers.goals}
          onChange={(p) => update('goals', p)}
          errors={errors}
        />
      );
    case 4:
      return (
        <ActivitySection
          value={answers.activity}
          onChange={(p) => update('activity', p)}
          errors={errors}
        />
      );
    case 5:
      return (
        <FoodPreferencesSection
          value={answers.preferences}
          onChange={(p) => update('preferences', p)}
          errors={errors}
        />
      );
    case 6:
      return (
        <View style={{ gap: spacing.xxl }}>
          <RestrictionsSection
            value={answers.restrictions}
            onChange={(p) => update('restrictions', p)}
            errors={errors}
          />
          <AllergiesSection
            value={answers.allergies}
            onChange={(p) => update('allergies', p)}
            errors={errors}
          />
        </View>
      );
    case 7:
      return (
        <MealRoutineSection
          value={answers.mealRoutine}
          onChange={(p) => update('mealRoutine', p)}
          errors={errors}
        />
      );
    case 8:
      return (
        <BudgetSection
          value={answers.budget}
          onChange={(p) => update('budget', p)}
          errors={errors}
        />
      );
    default:
      return (
        <Review
          answers={answers}
          onEdit={goTo}
          unsynced={unsynced}
          rejected={rejected}
        />
      );
  }
}

/**
 * Rodo stays on stage for the whole flow. Each step changes the page colour, what stands beside it and what it says:
 * `asks` on arrival, `thanks` once an answer changes. Never a comment on the answer itself.
 */
const STEP_ART: { field: FieldName; left: StickerName; right: StickerName; asks: string; thanks: string }[] = [
  { field: "yolk", left: "chat", right: "person", asks: "Nice to meet you!", thanks: "Got it" },
  { field: "sky", left: "pencil", right: "scale", asks: "Just between us", thanks: "Thank you" },
  { field: "peach", left: "star", right: "target", asks: "What matters to you?", thanks: "Good to know" },
  { field: "leaf", left: "water", right: "muscle", asks: "How do you move?", thanks: "Noted" },
  { field: "lilac", left: "plantain", right: "rice", asks: "Tell me what you love", thanks: "Yum. Noted" },
  { field: "yolk", left: "peanut", right: "carrot", asks: "I’ll keep these safe", thanks: "I’ll watch for that" },
  { field: "sky", left: "plate", right: "clock", asks: "When do we eat?", thanks: "See you then" },
  { field: "leaf", left: "yam", right: "wallet", asks: "What’s comfortable?", thanks: "I can work with that" },
  { field: "peach", left: "heart", right: "check", asks: "Does this look right?", thanks: "Does this look right?" },
];

export function OnboardingScreen() {
  const { colors, spacing, radii } = useTheme();
  const vm = useOnboardingViewModel();
  const { state, actions } = vm;
  const { result, answers, step, total, info } = state;

  if (result) {
    return (
      <View style={{ flex: 1 }}>
        <Screen
          field="yolk"
          stage={
            <View style={{ gap: spacing.md, paddingTop: spacing.lg }}>
              <Title align="center">Stay focused, eat well and enjoy the journey.</Title>
              <Scene size={132} mood="laugh" says="Let’s eat!" left="avocado" right="star" />
            </View>
          }>
          <Appear order={2}>
            <PlanSummary result={result} onContinue={() => actions.enterApp(result)} />
          </Appear>
        </Screen>
        <Confetti />
      </View>
    );
  }

  if (!answers) return <AuthLoading />;

  const heading = HEADINGS[step]!;
  const art = STEP_ART[step - 1] ?? STEP_ART[0]!;
  const pill = { borderRadius: radii.pill };
  return (
    <Screen
      field={art.field}
      keyboard
      page={step}
      top={
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 44 }}>
          {state.canGoBack ? <BackButton onPress={actions.back} /> : null}
          <OnboardingProgress step={step} total={total} />
          <Text variant="label" accessibilityRole="button" onPress={actions.signOut} style={{ paddingVertical: spacing.md }}>
            Sign out
          </Text>
        </View>
      }
      stage={
        <View style={{ gap: spacing.sm }}>
          <Text variant="caption" align="center" accessibilityLabel={`Step ${step} of ${total}: ${info.title}`}>
            {`Step ${step} of ${total}`}
          </Text>
          <Title align="center">{heading.title}</Title>
          <Text align="center">{heading.intro}</Text>
          <Scene left={art.left} right={art.right} says={state.reacted ? art.thanks : art.asks} reactTo={state.reactions} />
        </View>
      }
      footer={
        state.isReview ? (
          <>
            <Button title="Complete My Profile" style={pill} loading={state.completing} disabled={!state.online || state.waitingToSync} onPress={actions.finish} />
            {!state.online ? (
              <Text variant="caption" tone="secondary" align="center">
                Connect to the internet to finish. Your answers are saved on this phone.
              </Text>
            ) : state.waitingToSync ? (
              <Text variant="caption" tone="secondary" align="center">
                Syncing your answers…
              </Text>
            ) : null}
          </>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: spacing.md }}>
            {info.optional ? (
              <Button title="Skip for now" variant="ghost" fullWidth={false} style={[pill, { borderWidth: 0 }]} disabled={state.saving} onPress={actions.skip} />
            ) : (
              <View />
            )}
            <Button
              title={state.returnToReview ? "Save and review" : "Continue"}
              fullWidth={false}
              style={[pill, { paddingHorizontal: spacing.xxl }]}
              trailingIcon={<Text style={{ color: colors.onPrimary, fontSize: 18, lineHeight: 22 }}>→</Text>}
              loading={state.saving}
              onPress={actions.next}
            />
          </View>
        )
      }>
      {state.notice ? (
        <Text tone="warning" accessibilityLiveRegion="polite">
          {state.notice}
        </Text>
      ) : null}
      <FormError message={state.formError} />
      <Appear key={step} order={2}>
        <StepBody {...vm} answers={answers} />
      </Appear>
    </Screen>
  );
}
