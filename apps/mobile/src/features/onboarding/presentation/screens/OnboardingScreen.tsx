import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, View } from "react-native";

import { FormError } from "@/components/forms/FormError";
import { Button } from "@/components/ui/Button";
import { Appear, Confetti, Title } from "@/components/ui/motion";
import { Scene } from "@/components/ui/Scene";
import { Screen } from "@/components/ui/Screen";
import type { StickerName } from "@/components/ui/Sticker";
import { Text } from "@/components/ui/Text";
import { AuthLoading } from "@/features/auth/presentation/components/AuthLoading";
import { useSessionStore } from "@/features/auth/presentation/state/session-store";
import { ApiError } from "@/core/domain/errors";
import { useIsOnline } from "@/stores/network-store";
import { useTheme, type FieldName } from "@/theme";
import type { OnboardingCompleteResponse } from "@/types/api";
import { BackButton, OnboardingProgress } from "../components/chrome";
import { PlanSummary } from "../components/PlanSummary";
import { Review } from "../components/Review";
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
} from "../components/sections";
import {
  useCompleteOnboarding,
  useEnterApp,
  useOnboardingBootstrap,
  useSaveStep,
  useSyncUnsynced,
} from "../queries";
import {
  firstIncompleteStep,
  normaliseServerErrors,
  REVIEW_STEP,
  STEPS,
  TOTAL_STEPS,
  validateStep,
} from "../../domain/usecases/steps";
import { useOnboardingStore } from "../state/onboarding-store";
import type { FieldErrors, OnboardingAnswers } from "../../domain/models/onboarding";

const HEADINGS: Record<number, { title: string; intro: string }> = {
  1: {
    title: "A little about you",
    intro: "The basics, so suggestions fit you. Only your name is required.",
  },
  2: {
    title: "Your measurements",
    intro: "Optional, but they make energy estimates more accurate.",
  },
  3: {
    title: "What’s your goal?",
    intro: "Choose one main goal. You can change it at any time.",
  },
  4: {
    title: "How active are you day to day?",
    intro: "Think about a typical week, including work and getting around.",
  },
  5: {
    title: "Foods you enjoy",
    intro: "We use these to suggest meals you will actually want to eat.",
  },
  6: {
    title: "Restrictions and allergies",
    intro:
      "Restrictions are how you choose to eat. Allergies are kept separately as safety rules.",
  },
  7: {
    title: "Your meal routine",
    intro: "When you usually eat, so reminders and plans fit your day.",
  },
  8: {
    title: "Your food budget",
    intro: "Optional. We favour affordable local foods that fit it.",
  },
  9: {
    title: "Check your profile",
    intro: "Make sure everything looks right. Tap Edit to change a section.",
  },
};

function StepBody({
  step,
  answers,
  errors,
  goTo,
}: {
  step: number;
  answers: OnboardingAnswers;
  errors: FieldErrors;
  goTo: (s: number) => void;
}) {
  const update = useOnboardingStore((s) => s.update);
  const unsynced = useOnboardingStore((s) => s.unsynced);
  const rejected = useOnboardingStore((s) => s.rejected);
  const { spacing } = useTheme();
  switch (step) {
    case 1:
      return (
        <PersonalSection
          value={answers.personal}
          onChange={(p) => update("personal", p)}
          errors={errors}
        />
      );
    case 2:
      return (
        <MeasurementsSection
          value={answers.measurements}
          onChange={(p) => update("measurements", p)}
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
          onChange={(p) => update("goals", p)}
          errors={errors}
        />
      );
    case 4:
      return (
        <ActivitySection
          value={answers.activity}
          onChange={(p) => update("activity", p)}
          errors={errors}
        />
      );
    case 5:
      return (
        <FoodPreferencesSection
          value={answers.preferences}
          onChange={(p) => update("preferences", p)}
          errors={errors}
        />
      );
    case 6:
      return (
        <View style={{ gap: spacing.xxl }}>
          <RestrictionsSection
            value={answers.restrictions}
            onChange={(p) => update("restrictions", p)}
            errors={errors}
          />
          <AllergiesSection
            value={answers.allergies}
            onChange={(p) => update("allergies", p)}
            errors={errors}
          />
        </View>
      );
    case 7:
      return (
        <MealRoutineSection
          value={answers.mealRoutine}
          onChange={(p) => update("mealRoutine", p)}
          errors={errors}
        />
      );
    case 8:
      return (
        <BudgetSection
          value={answers.budget}
          onChange={(p) => update("budget", p)}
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

/** Counts settled changes to the answers, and says which step the last one was on. Waits for typing and dragging to pause. */
function useReaction(step: number, answers: OnboardingAnswers | null) {
  const now = answers && JSON.stringify(answers);
  const last = useRef(now);
  const [reaction, setReaction] = useState({ step: 0, count: 0 });
  useEffect(() => {
    if (!now || last.current === now) return;
    // The first answers come from storage or the server, not from the person.
    if (!last.current) {
      last.current = now;
      return;
    }
    const timer = setTimeout(() => {
      last.current = now;
      setReaction((r) => ({ step, count: r.count + 1 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [now, step]);
  return reaction;
}

export function OnboardingScreen() {
  const { colors, spacing, radii } = useTheme();
  const { ready } = useOnboardingBootstrap();
  const { pendingCount } = useSyncUnsynced();
  const step = useOnboardingStore((s) => s.step);
  const answers = useOnboardingStore((s) => s.answers);
  const setStep = useOnboardingStore((s) => s.setStep);
  const signOut = useSessionStore((s) => s.signOut);
  const { save, pending } = useSaveStep();
  const complete = useCompleteOnboarding();
  const enterApp = useEnterApp();
  const [result, setResult] = useState<OnboardingCompleteResponse | null>(null);
  const online = useIsOnline();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [returnToReview, setReturnToReview] = useState(false);
  const reaction = useReaction(step, answers);

  const goTo = useCallback(
    (s: number) => {
      setErrors({});
      setFormError(null);
      if (
        s !== REVIEW_STEP &&
        useOnboardingStore.getState().step === REVIEW_STEP
      )
        setReturnToReview(true);
      if (s === REVIEW_STEP) setReturnToReview(false);
      setStep(Math.min(TOTAL_STEPS, Math.max(1, s)));
    },
    [setStep],
  );

  const back = useCallback(() => {
    if (step > 1) {
      goTo(returnToReview ? REVIEW_STEP : step - 1);
      return true;
    }
    return false;
  }, [goTo, step, returnToReview]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", back);
    return () => sub.remove();
  }, [back]);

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
            <PlanSummary result={result} onContinue={() => enterApp(result)} />
          </Appear>
        </Screen>
        <Confetti />
      </View>
    );
  }

  if (!ready || !answers) return <AuthLoading />;

  const info = STEPS[step - 1]!;
  const heading = HEADINGS[step]!;
  const art = STEP_ART[step - 1] ?? STEP_ART[0]!;
  const isReview = step === REVIEW_STEP;
  const nextStep = returnToReview ? REVIEW_STEP : step + 1;

  const advance = async (skip: boolean) => {
    if (pending) return;
    setFormError(null);
    setNotice(null);
    if (!skip) {
      const e = validateStep(step, answers);
      setErrors(e);
      if (Object.keys(e).length) {
        setFormError("Please check the highlighted answers.");
        return;
      }
    }
    const res = await save(step, { skip });
    if (res.kind === "invalid") {
      setErrors(res.errors);
      setFormError("Please check the highlighted answers.");
      return;
    }
    if (res.kind === "failed") {
      setFormError(res.message);
      return;
    }
    if (res.kind === "offline")
      setNotice(
        "You’re offline. Your answers are saved on this phone and will sync when you reconnect.",
      );
    goTo(nextStep);
  };

  const finish = () => {
    if (complete.isPending) return;
    const missing = firstIncompleteStep(answers);
    if (missing) {
      setFormError("A required answer is missing. Please complete this step.");
      goTo(missing);
      setErrors(validateStep(missing, answers));
      return;
    }
    setFormError(null);
    complete.mutate(undefined, {
      onSuccess: (res) => setResult(res),
      onError: (err) => {
        if (err instanceof ApiError && err.status === 422) {
          const e = normaliseServerErrors(err.details);
          setFormError(err.message || "Some answers need another look.");
          setErrors(e);
        } else {
          setFormError(
            err instanceof ApiError
              ? err.userMessage
              : "Something went wrong. Please try again.",
          );
        }
      },
    });
  };

  const waitingToSync = pendingCount > 0;
  const pill = { borderRadius: radii.pill };
  return (
    <Screen
      field={art.field}
      keyboard
      page={step}
      top={
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 44 }}>
          {step > 1 ? <BackButton onPress={back} /> : null}
          <OnboardingProgress step={step} total={TOTAL_STEPS} />
          <Text variant="label" accessibilityRole="button" onPress={() => void signOut()} style={{ paddingVertical: spacing.md }}>
            Sign out
          </Text>
        </View>
      }
      stage={
        <View style={{ gap: spacing.sm }}>
          <Text variant="caption" align="center" accessibilityLabel={`Step ${step} of ${TOTAL_STEPS}: ${info.title}`}>
            {`Step ${step} of ${TOTAL_STEPS}`}
          </Text>
          <Title align="center">{heading.title}</Title>
          <Text align="center">{heading.intro}</Text>
          <Scene left={art.left} right={art.right} says={reaction.step === step ? art.thanks : art.asks} reactTo={reaction.count} />
        </View>
      }
      footer={
        isReview ? (
          <>
            <Button title="Complete My Profile" style={pill} loading={complete.isPending} disabled={!online || waitingToSync} onPress={finish} />
            {!online ? (
              <Text variant="caption" tone="secondary" align="center">
                Connect to the internet to finish. Your answers are saved on this phone.
              </Text>
            ) : waitingToSync ? (
              <Text variant="caption" tone="secondary" align="center">
                Syncing your answers…
              </Text>
            ) : null}
          </>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: spacing.md }}>
            {info.optional ? (
              <Button title="Skip for now" variant="ghost" fullWidth={false} style={[pill, { borderWidth: 0 }]} disabled={pending} onPress={() => void advance(true)} />
            ) : (
              <View />
            )}
            <Button
              title={returnToReview ? "Save and review" : "Continue"}
              fullWidth={false}
              style={[pill, { paddingHorizontal: spacing.xxl }]}
              trailingIcon={<Text style={{ color: colors.onPrimary, fontSize: 18, lineHeight: 22 }}>→</Text>}
              loading={pending}
              onPress={() => void advance(false)}
            />
          </View>
        )
      }>
      {notice ? (
        <Text tone="warning" accessibilityLiveRegion="polite">
          {notice}
        </Text>
      ) : null}
      <FormError message={formError} />
      <Appear key={step} order={2}>
        <StepBody step={step} answers={answers} errors={errors} goTo={goTo} />
      </Appear>
    </Screen>
  );
}
