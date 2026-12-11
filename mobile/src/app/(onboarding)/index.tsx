import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormError } from '@/components/forms/FormError';
import { Button, OfflineBanner, StepProgress, Text } from '@/components/ui';
import { useCompleteOnboarding, useOnboardingBootstrap, useSyncProgress } from '@/features/onboarding/hooks';
import { firstInvalidStep, TOTAL_STEPS, validateStep } from '@/features/onboarding/model';
import {
  AIPersonalisationStep,
  BudgetStep,
  DietStep,
  FoodPreferencesStep,
  GoalStep,
  LifestyleStep,
  PersonalStep,
  SummaryStep,
  WelcomeStep,
  type StepProps,
} from '@/features/onboarding/steps';
import { useOnboardingStore } from '@/features/onboarding/store';
import { ApiError, errorMessage } from '@/services/api/errors';
import { useIsOnline } from '@/stores/network-store';
import { useSessionStore } from '@/stores/session-store';
import { useTheme } from '@/theme';

const STEPS: Record<number, (p: StepProps) => React.ReactElement> = {
  1: WelcomeStep,
  2: PersonalStep,
  3: GoalStep,
  4: DietStep,
  5: FoodPreferencesStep,
  6: LifestyleStep,
  7: BudgetStep,
  8: SummaryStep,
  9: AIPersonalisationStep,
};

export default function Onboarding() {
  const { colors, spacing } = useTheme();
  const { ready } = useOnboardingBootstrap();
  useSyncProgress();
  const step = useOnboardingStore((s) => s.step);
  const draft = useOnboardingStore((s) => s.draft);
  const update = useOnboardingStore((s) => s.update);
  const setStep = useOnboardingStore((s) => s.setStep);
  const signOut = useSessionStore((s) => s.signOut);
  const complete = useCompleteOnboarding();
  const online = useIsOnline();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const goTo = useCallback(
    (s: number) => {
      setErrors({});
      setFormError(null);
      setStep(Math.min(TOTAL_STEPS, Math.max(1, s)));
      scroll.current?.scrollTo({ y: 0, animated: false });
    },
    [setStep],
  );

  const back = useCallback(() => {
    if (step > 1) {
      goTo(step - 1);
      return true;
    }
    return false;
  }, [goTo, step]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  const next = () => {
    const e = validateStep(step, draft);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (step === 8) {
      const invalid = firstInvalidStep(draft);
      if (invalid) return goTo(invalid);
    }
    if (step < TOTAL_STEPS) return goTo(step + 1);
    setFormError(null);
    complete.mutate(draft, {
      onError: (err) => {
        if (err instanceof ApiError && err.code === 'VALIDATION_FAILED') {
          setFormError('Some answers need another look. Please review your summary.');
          goTo(8);
        } else {
          setFormError(errorMessage(err));
        }
      },
    });
  };

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const Step = STEPS[step] ?? WelcomeStep;
  const isLast = step === TOTAL_STEPS;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <OfflineBanner />
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          {step > 1 ? <Button title="Back" variant="ghost" size="sm" fullWidth={false} onPress={back} /> : <View />}
          <Text variant="caption" tone="secondary">
            Step {step} of {TOTAL_STEPS}
          </Text>
          <Button title="Sign out" variant="ghost" size="sm" fullWidth={false} onPress={() => void signOut()} />
        </View>
        <StepProgress step={step} total={TOTAL_STEPS} />
      </View>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
        <FormError message={formError} />
        <Step draft={draft} update={update} errors={errors} goTo={goTo} />
      </ScrollView>
      <View style={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.md, paddingTop: spacing.sm }}>
        <Button
          title={step === 1 ? 'Let’s begin' : step === 8 ? 'Looks good' : isLast ? 'Finish setup' : 'Continue'}
          loading={complete.isPending}
          disabled={isLast && !online}
          onPress={next}
        />
        {isLast && !online ? (
          <Text variant="caption" tone="secondary" align="center" style={{ marginTop: spacing.xs }}>
            Connect to the internet to finish setting up.
          </Text>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
