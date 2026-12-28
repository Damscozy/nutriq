import { useState } from 'react';

import { confirm } from '@/components/ui/ConfirmSheet';
import { errorMessage } from '@/core/domain/errors';
import { shortDay } from '@/utils/dates';
import { todayISO } from '@/utils/format';

import { GOAL_LIMITS, goalShare } from '../../domain/usecases/hydration';
import { useDeleteWater, useHydrationDay, useHydrationHistory, useHydrationRecommendation, useLogWater, usePendingWater, useSetWaterTarget } from '../queries';

/** The nearest amount the goal's ruler can show. */
const onDial = (ml: number) => Math.min(GOAL_LIMITS.max, Math.max(GOAL_LIMITS.min, Math.round(ml / 50) * 50));

export function useHydrationViewModel() {
  const date = todayISO();
  const day = useHydrationDay(date);
  const history = useHydrationHistory(date, 7);
  const rec = useHydrationRecommendation();
  const log = useLogWater();
  const del = useDeleteWater(date);
  const setTarget = useSetWaterTarget();
  const [sheet, setSheet] = useState<'amount' | 'goal' | null>(null);
  const [amount, setAmount] = useState(330);
  const [goal, setGoal] = useState(2000);
  // Drinks still waiting to be sent count straight away.
  const total = (day.data?.total_ml ?? 0) + usePendingWater(date);
  const closeSheet = () => setSheet(null);
  const suggested = rec.data ? onDial(rec.data.recommended_ml) : null;
  return {
    state: {
      date,
      loading: day.isPending,
      error: day.isError ? day.error : null,
      day: day.data,
      week: history.data?.map((p) => ({ key: p.date, label: shortDay(p.date).weekday, value: p.total_ml, goal: p.target_ml })),
      total,
      share: goalShare(total, day.data?.target_ml ?? 0),
      sheet,
      amount,
      deleteError: del.error ? errorMessage(del.error) : null,
      suggestion: rec.data,
      suggestionError: rec.isError ? errorMessage(rec.error) : null,
      goal,
      goalIsSuggestion: goal === suggested,
      savingGoal: setTarget.isPending,
      goalError: setTarget.error ? errorMessage(setTarget.error) : null,
    },
    actions: {
      retry: () => void day.refetch(),
      log: (ml: number) => void log(ml),
      openAmount: () => setSheet('amount'),
      openGoal: () => {
        setTarget.reset();
        setGoal(onDial(day.data?.target_ml ?? 2000));
        setSheet('goal');
      },
      closeSheet,
      setAmount: (ml: number | null) => ml && setAmount(ml),
      addAmount: () => {
        void log(amount);
        closeSheet();
      },
      removeEntry: (id: string) => confirm({ title: 'Remove this entry?', action: 'Remove', danger: true, onConfirm: () => del.mutate(id) }),
      setGoal: (ml: number | null) => ml && setGoal(ml),
      useSuggestion: () => suggested && setGoal(suggested),
      saveGoal: () => setTarget.mutate(goal, { onSuccess: closeSheet }),
    },
  };
}
