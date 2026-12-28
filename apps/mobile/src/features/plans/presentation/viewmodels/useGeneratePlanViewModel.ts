import { router } from 'expo-router';
import { useState } from 'react';

import { ApiError, errorMessage } from '@/core/domain/errors';
import { useAssistantStatus } from '@/features/assistant/presentation/queries';
import { upgradeTriggerFor } from '@/features/subscriptions/domain/usecases/upgradeErrors';
import { useSubscription } from '@/features/subscriptions/presentation/hooks/useSubscription';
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
  const useAI = aiConfigured && wantsAI;
  const fields = generate.error instanceof ApiError ? generate.error.details : {};
  // Display only: the server enforces advanced_meal_plans on every request.
  const advanced = !sub.status || sub.hasEntitlement('advanced_meal_plans');
  const needsUpgrade = !advanced && (period === 'monthly' || useAI);
  return {
    state: {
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
      setPeriod,
      setStart,
      setNotes,
      setUseAI,
      toggleConsent: () => setConsent((c) => !c),
      submit: () => generate.mutate({ period, startDate: start, notes, useAI }, { onSuccess: (plan) => router.replace(`/plan/${plan.id}`) }),
      completeProfile: () => router.push('/profile'),
    },
  };
}
