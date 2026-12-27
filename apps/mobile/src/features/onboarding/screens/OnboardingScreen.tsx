import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  ScrollView,
  View,
} from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { FormError } from "@/components/forms/FormError";
import { Button } from "@/components/ui/Button";
import { Mascot } from "@/components/ui/Mascot";
import { Appear, Pop, useGlide, type AppearFrom } from "@/components/ui/motion";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { Sticker, type StickerName } from "@/components/ui/Sticker";
import { Text } from "@/components/ui/Text";
import { AuthLoading } from "@/features/auth/components/AuthLoading";
import { useSessionStore } from "@/features/auth/stores/session-store";
import { ApiError } from "@/services/api/errors";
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
} from "../hooks";
import {
  firstIncompleteStep,
  normaliseServerErrors,
  REVIEW_STEP,
  STEPS,
  TOTAL_STEPS,
  validateStep,
} from "../services/steps";
import { useOnboardingStore } from "../stores/onboarding-store";
import type { FieldErrors, OnboardingAnswers } from "../types";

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

/** Rodo stays on stage for the whole flow. Each step changes the page colour and what stands beside it. */
const STEP_ART: { field: FieldName; sticker: StickerName }[] = [
  { field: "yolk", sticker: "person" },
  { field: "sky", sticker: "scale" },
  { field: "peach", sticker: "target" },
  { field: "leaf", sticker: "muscle" },
  { field: "lilac", sticker: "rice" },
  { field: "yolk", sticker: "carrot" },
  { field: "sky", sticker: "clock" },
  { field: "leaf", sticker: "wallet" },
  { field: "peach", sticker: "check" },
];

export function OnboardingScreen() {
  const { colors, fields, spacing, sizes, radii } = useTheme();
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
  const [from, setFrom] = useState<AppearFrom>("below");
  const glide = useGlide("backgroundColor");
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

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
      setFrom(s < useOnboardingStore.getState().step ? "left" : "right");
      setStep(Math.min(TOTAL_STEPS, Math.max(1, s)));
      scroll.current?.scrollTo({ y: 0, animated: false });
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
      <View style={{ flex: 1, backgroundColor: fields.yolk }}>
        <SafeAreaView style={{ flex: 1 }}>
          <ScrollView>
            <View
            style={{
              padding: spacing.xl,
              gap: spacing.lg,
              width: "100%",
              maxWidth: sizes.maxContentWidth,
              alignSelf: "center",
            }}
          >
            <Mascot size={128} />
            <Text
              variant="h1"
              align="center"
              accessibilityRole="header"
              
            >
              Stay focused, eat well and enjoy the journey.
            </Text>
            <Appear order={2}>
              <PlanSummary result={result} onContinue={() => enterApp(result)} />
            </Appear>
            </View>
          </ScrollView>
        </SafeAreaView>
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
    <Animated.View style={[glide, { flex: 1, backgroundColor: fields[art.field] }]}>
      <SafeAreaView style={{ flex: 1 }} edges={["bottom", "left", "right"]}>
        <View>
          <SafeAreaView edges={["top"]} />
        </View>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior="padding"
        >
          <OfflineBanner />
          <View
            style={{
              paddingHorizontal: spacing.xl,
              paddingVertical: spacing.sm,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              minHeight: 52,
            }}
          >
            {step > 1 ? (
              <BackButton onPress={back} />
            ) : (
              <View style={{ width: 44 }} />
            )}
            <Text
              variant="caption"
              style={{ color: colors.text }}
              accessibilityLabel={`Step ${step} of ${TOTAL_STEPS}: ${info.title}`}
            >
              {`Step ${step} of ${TOTAL_STEPS}`}
            </Text>
            <Text
              variant="label"
              accessibilityRole="button"
              onPress={() => void signOut()}
              style={{ color: colors.text, paddingVertical: spacing.sm }}
            >
              Sign out
            </Text>
          </View>
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <View
              style={{
                padding: spacing.xl,
                paddingTop: spacing.sm,
                gap: spacing.lg,
                width: "100%",
                maxWidth: sizes.maxContentWidth,
                alignSelf: "center",
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "flex-end" }}>
                <Mascot size={116} reactTo={JSON.stringify(answers)} />
                <Pop key={step} style={{ marginLeft: -14 }}>
                  <Sticker name={art.sticker} size={76} tilt={8} />
                </Pop>
              </View>
              <Appear key={step} from={from} style={{ gap: spacing.lg }}>
              <View style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
                <Text
                  variant="h1"
                  align="center"
                  accessibilityRole="header"
                  
                >
                  {heading.title}
                </Text>
                <Text align="center">
                  {heading.intro}
                </Text>
              </View>
              {notice ? (
                <Text tone="warning" accessibilityLiveRegion="polite">
                  {notice}
                </Text>
              ) : null}
              <FormError message={formError} />
              <StepBody
                step={step}
                answers={answers}
                errors={errors}
                goTo={goTo}
              />
              </Appear>
            </View>
          </ScrollView>
          <View
            style={{
              paddingHorizontal: spacing.xl,
              paddingBottom: spacing.md,
              paddingTop: spacing.md,
              gap: spacing.md,
              width: "100%",
              maxWidth: sizes.maxContentWidth,
              alignSelf: "center",
            }}
          >
            <OnboardingProgress step={step} total={TOTAL_STEPS} />
            {isReview ? (
              <>
                <Button
                  title="Complete My Profile"
                  style={pill}
                  loading={complete.isPending}
                  disabled={!online || waitingToSync}
                  onPress={finish}
                />
                {!online ? (
                  <Text variant="caption" tone="secondary" align="center">
                    Connect to the internet to finish. Your answers are saved on
                    this phone.
                  </Text>
                ) : waitingToSync ? (
                  <Text variant="caption" tone="secondary" align="center">
                    Syncing your answers…
                  </Text>
                ) : null}
              </>
            ) : (
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  columnGap: spacing.md,
                }}
              >
                {info.optional ? (
                  <Button
                    title="Skip for now"
                    variant="ghost"
                    fullWidth={false}
                    style={[pill, { borderWidth: 0 }]}
                    disabled={pending}
                    onPress={() => void advance(true)}
                  />
                ) : (
                  <View />
                )}
                <Button
                  title={returnToReview ? "Save and review" : "Continue"}
                  fullWidth={false}
                  style={[pill, { paddingHorizontal: spacing.xxl }]}
                  trailingIcon={
                    <Text
                      style={{
                        color: colors.onPrimary,
                        fontSize: 18,
                        lineHeight: 22,
                      }}
                    >
                      →
                    </Text>
                  }
                  loading={pending}
                  onPress={() => void advance(false)}
                />
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Animated.View>
  );
}
