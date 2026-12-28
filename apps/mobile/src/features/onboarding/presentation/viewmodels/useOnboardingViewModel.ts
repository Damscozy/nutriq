import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { track } from '@/services/analytics/analytics';
import { screenOpened } from '@/services/analytics/screens';
import { useIsOnline } from '@/stores/network-store';
import type { OnboardingCompleteResponse } from '@/types/api';

import { onboardingUseCases } from '../../di';
import type { FieldErrors, OnboardingAnswers } from '../../domain/models/onboarding';
import { completionFailure } from '../../domain/usecases/onboarding';
import { firstIncompleteStep, REVIEW_STEP, STEPS, TOTAL_STEPS, validateStep } from '../../domain/usecases/steps';
import { useCompleteOnboarding, useEnterApp, useOnboardingBootstrap, useSyncUnsynced } from '../queries';
import { useOnboardingStore } from '../state/onboarding-store';

const CHECK_ANSWERS = 'Please check the highlighted answers.';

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

export type OnboardingViewModel = ReturnType<typeof useOnboardingViewModel>;

export function useOnboardingViewModel() {
  const { ready } = useOnboardingBootstrap();
  const { pendingCount } = useSyncUnsynced();
  const step = useOnboardingStore((s) => s.step);
  const answers = useOnboardingStore((s) => s.answers);
  const setStep = useOnboardingStore((s) => s.setStep);
  const update = useOnboardingStore((s) => s.update);
  const unsynced = useOnboardingStore((s) => s.unsynced);
  const rejected = useOnboardingStore((s) => s.rejected);
  const signOut = useSessionStore((s) => s.signOut);
  const complete = useCompleteOnboarding();
  const enterApp = useEnterApp();
  const online = useIsOnline();
  const [result, setResult] = useState<OnboardingCompleteResponse | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [returnToReview, setReturnToReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const reaction = useReaction(step, answers);

  useEffect(() => {
    if (ready) screenOpened('onboarding', step);
  }, [ready, step]);

  const goTo = useCallback(
    (s: number) => {
      setErrors({});
      setFormError(null);
      if (s !== REVIEW_STEP && useOnboardingStore.getState().step === REVIEW_STEP) setReturnToReview(true);
      if (s === REVIEW_STEP) setReturnToReview(false);
      setStep(Math.min(TOTAL_STEPS, Math.max(1, s)));
    },
    [setStep],
  );

  const back = useCallback(() => {
    if (step <= 1) return false;
    goTo(returnToReview ? REVIEW_STEP : step - 1);
    return true;
  }, [goTo, step, returnToReview]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  const advance = async (skip: boolean) => {
    if (inFlight.current || !answers) return;
    setFormError(null);
    setNotice(null);
    if (!skip) {
      const e = validateStep(step, answers);
      setErrors(e);
      if (Object.keys(e).length) return setFormError(CHECK_ANSWERS);
    }
    inFlight.current = true;
    setSaving(true);
    const res = await onboardingUseCases.saveStep(step, answers, { skip });
    inFlight.current = false;
    setSaving(false);
    if (res.kind === 'invalid') {
      setErrors(res.errors);
      return setFormError(CHECK_ANSWERS);
    }
    if (res.kind === 'failed') return setFormError(res.message);
    const { markSaved, markUnsynced } = useOnboardingStore.getState();
    if (res.kind === 'offline') {
      markUnsynced(step);
      setNotice('You’re offline. Your answers are saved on this phone and will sync when you reconnect.');
    } else {
      markSaved(step);
    }
    goTo(returnToReview ? REVIEW_STEP : step + 1);
  };

  const finish = () => {
    if (complete.isPending || !answers) return;
    const missing = firstIncompleteStep(answers);
    if (missing) {
      goTo(missing);
      setFormError('A required answer is missing. Please complete this step.');
      setErrors(validateStep(missing, answers));
      return;
    }
    setFormError(null);
    complete.mutate(undefined, {
      onSuccess: (r) => {
        track('onboarding_completed');
        setResult(r);
      },
      onError: (err) => {
        const failure = completionFailure(err);
        setFormError(failure.message);
        if (failure.errors) setErrors(failure.errors);
      },
    });
  };

  return {
    state: {
      /** Null until saved progress has been read. */
      answers: ready ? answers : null,
      step,
      total: TOTAL_STEPS,
      info: STEPS[step - 1]!,
      isReview: step === REVIEW_STEP,
      canGoBack: step > 1,
      returnToReview,
      errors,
      formError,
      notice,
      unsynced,
      rejected,
      online,
      waitingToSync: pendingCount > 0,
      saving,
      completing: complete.isPending,
      result,
      /** An answer changed on this step, and how many changes there were in all. */
      reacted: reaction.step === step,
      reactions: reaction.count,
    },
    actions: {
      update,
      goTo,
      back,
      next: () => void advance(false),
      skip: () => void advance(true),
      finish,
      enterApp,
      signOut: () => void signOut(),
    },
  };
}
