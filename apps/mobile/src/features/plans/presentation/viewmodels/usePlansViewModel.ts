import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import { parseISODate, shortDay } from '@/utils/dates';
import { todayISO } from '@/utils/format';

import { finishedDates, plansToReview, visibleDates } from '../../domain/models/plan';
import { useActivePlan, useMealAction, usePlans } from '../queries';

export function usePlansViewModel() {
  const active = useActivePlan();
  const others = usePlans();
  const act = useMealAction();
  const [picked, setPicked] = useState<string | null>(null);
  const today = todayISO();
  const plan = active.data;
  const dates = useMemo(() => plan?.days.map((d) => d.date) ?? [], [plan]);
  const selected = picked ?? dates.find((d) => d >= today) ?? dates[0] ?? today;
  const days = useMemo(() => visibleDates(dates, today).map((date) => ({ date, ...shortDay(date) })), [dates, today]);
  const doneDates = useMemo(() => (plan ? finishedDates(plan, today) : []), [plan, today]);
  return {
    state: {
      loading: active.isPending,
      error: active.isError && !plan ? active.error : null,
      plan,
      toReview: plansToReview(others.data ?? []),
      days,
      doneDates,
      selected,
      day: plan?.days.find((d) => d.date === selected),
      dayName: selected === today ? 'Today' : shortDay(selected).weekday,
      dateLabel: parseISODate(selected).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
      /** Meals can be marked eaten on the day or afterwards, not ahead of time. */
      canLog: selected <= today,
    },
    actions: {
      retry: () => void active.refetch(),
      selectDay: setPicked,
      createPlan: () => router.push('/plan/generate'),
      openPlan: (id: string) => router.push(`/plan/${id}`),
      openMeal: (id: string) => router.push(`/meal/${id}`),
      complete: (id: string) => act(id, 'complete'),
      skip: (id: string) => act(id, 'skip'),
    },
  };
}
