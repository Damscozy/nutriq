import { useState } from 'react';

import { confirm } from '@/components/ui/ConfirmSheet';
import { errorMessage } from '@/core/domain/errors';
import { shortDay } from '@/utils/dates';
import { todayISO } from '@/utils/format';

import { DRINK_LIMITS, GOAL_LIMITS, parseMl } from '../../domain/usecases/hydration';
import { useDeleteWater, useHydrationDay, useHydrationHistory, useHydrationRecommendation, useLogWater, useSetWaterTarget } from '../queries';

export function useHydrationViewModel() {
  const date = todayISO();
  const day = useHydrationDay(date);
  const history = useHydrationHistory(date, 7);
  const rec = useHydrationRecommendation();
  const log = useLogWater();
  const del = useDeleteWater(date);
  const setTarget = useSetWaterTarget();
  const [amount, setAmount] = useState('');
  const [goal, setGoal] = useState('');
  const amountMl = parseMl(amount, DRINK_LIMITS);
  const goalMl = parseMl(goal, GOAL_LIMITS);
  return {
    state: {
      date,
      loading: day.isPending,
      error: day.isError ? day.error : null,
      day: day.data,
      week: history.data?.map((p) => ({ key: p.date, label: shortDay(p.date).weekday, value: p.total_ml, goal: p.target_ml })),
      amount,
      canLog: amountMl !== null,
      deleteError: del.error ? errorMessage(del.error) : null,
      suggestion: rec.data,
      suggestionError: rec.isError ? errorMessage(rec.error) : null,
      goal,
      canSaveGoal: goalMl !== null,
      savingGoal: setTarget.isPending,
      goalError: setTarget.error ? errorMessage(setTarget.error) : null,
    },
    actions: {
      retry: () => void day.refetch(),
      setAmount,
      logQuick: (ml: number) => void log(ml),
      logAmount: () => {
        if (amountMl === null) return;
        log(amountMl);
        setAmount('');
      },
      removeEntry: (id: string) => confirm({ title: 'Remove this entry?', action: 'Remove', danger: true, onConfirm: () => del.mutate(id) }),
      setGoal,
      saveGoal: () => {
        if (goalMl !== null) setTarget.mutate(goalMl, { onSuccess: () => setGoal('') });
      },
      acceptSuggestion: () => {
        if (rec.data) setTarget.mutate(rec.data.recommended_ml);
      },
    },
  };
}
