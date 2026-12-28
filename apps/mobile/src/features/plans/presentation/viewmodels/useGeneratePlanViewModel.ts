import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

import { ApiError, errorMessage } from '@/core/domain/errors';
import { useAssistantStatus } from '@/features/assistant/presentation/queries';
import { upgradeTriggerFor } from '@/features/subscriptions/domain/usecases/upgradeErrors';
import { useSubscription } from '@/features/subscriptions/presentation/queries';
import { useIsOnline } from '@/stores/network-store';
import type { PlanPeriod } from '@/types/api';
import { addDaysISO, nextMonday } from '@/utils/dates';
import { todayISO } from '@/utils/format';

import { useGeneratePlan } from '../queries';

export function useGeneratePlanViewModel() {
  const online = useIsOnline();
  const aiConfigured = useAssistantStatus().data?.configured === true;
  const sub = useSubscription();
  const generate = useGeneratePlan();
  const today = todayISO();
  const [period, setPeriod] = useState<PlanPeriod>('weekly');
  const [start, setStart] = useState(today);
  const [notes, setNotes] = useState('');
  const [wantsAI, setUseAI] = useState(false);
  const [consent, setConsent] = useState(false);
  const [step, setStep] = useState(1);
  const [answers, setAnswers] = useState(0);
  const answered = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setAnswers((n) => n + 1);
  };
  const back = () => (step > 1 ? setStep(step - 1) : router.back());
  useEffect(() => {
    if (step === 1) return;
    // Android's back button goes back a step first.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep(step - 1);
      return true;
    });
    return () => sub.remove();
  }, [step]);
  const useAI = aiConfigured && wantsAI;
  const fields = generate.error instanceof ApiError ? generate.error.details : {};
  // Display only: the server enforces advanced_meal_plans on every request.
  const advanced = !sub.status || sub.hasEntitlement('advanced_meal_plans');
  const needsUpgrade = !advanced && (period === 'monthly' || useAI);
  return {
    state: {
      step,
      /** Counts what was picked, so Rodo can react to it. */
      answers,
      online,
      aiConfigured,
      advanced,
      period,
      start,
      starts: [
        { value: today, label: 'Today' },
        { value: addDaysISO(today, 1), label: 'Tomorrow' },
        { value: nextMonday(today), label: 'Next Monday' },
      ],
      notes,
      useAI,
      consent,
      canSubmit: consent && online && !needsUpgrade,
      generating: generate.isPending,
      showUpgrade: needsUpgrade || !!upgradeTriggerFor(generate.error),
      notesError: fields.notes,
      profileIncomplete: !!fields.profile,
      error: generate.error ? (fields.profile ?? fields.start_date ?? errorMessage(generate.error)) : null,
    },
    actions: {
      next: () => setStep((s) => s + 1),
      back,
      setPeriod: answered(setPeriod),
      setStart: answered(setStart),
      setNotes,
      setUseAI: answered(setUseAI),
      toggleConsent: () => answered(setConsent)(!consent),
      submit: () => generate.mutate({ period, startDate: start, notes, useAI }, { onSuccess: (plan) => router.replace(`/plan/${plan.id}`) }),
      completeProfile: () => router.push('/profile'),
    },
  };
}
