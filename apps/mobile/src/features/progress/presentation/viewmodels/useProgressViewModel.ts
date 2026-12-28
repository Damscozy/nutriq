import { useMemo, useState } from 'react';

import { useProfile, useTargets } from '@/features/profile/presentation/queries';
import { upgradeTriggerFor } from '@/features/subscriptions/domain/usecases/upgradeErrors';
import { parseISODate, shortDay } from '@/utils/dates';
import { formatKcal, todayISO } from '@/utils/format';
import { formatWeight, signedWeight } from '@/utils/units';

import type { Period } from '../../domain/repositories/ProgressRepository';
import { useProgressSummary } from '../queries';

export function useProgressViewModel() {
  const [period, setPeriod] = useState<Period>('week');
  const summary = useProgressSummary(period, todayISO());
  const unit = useProfile().data?.weight_unit ?? 'kg';
  const target = useTargets().data?.calories;
  const s = summary.data;
  const needsUpgrade = summary.isError && !!upgradeTriggerFor(summary.error);
  const days = useMemo(
    () => (s?.days ?? []).map((d) => ({ ...d, label: period === 'week' ? shortDay(d.date).weekday : String(parseISODate(d.date).getDate()) })),
    [s, period],
  );
  return {
    state: {
      period,
      unit,
      loading: summary.isPending,
      needsUpgrade,
      error: summary.isError && !needsUpgrade ? summary.error : null,
      stats: s
        ? [
            {
              label: 'Meals eaten',
              value: s.adherence.planned > 0 ? `${Math.round(s.adherence.rate * 100)}%` : '—',
              hint: `${s.adherence.completed} of ${s.adherence.planned} planned`,
            },
            {
              label: 'Weight change',
              value: s.weight.change_kg != null ? signedWeight(s.weight.change_kg, unit) : '—',
              hint: s.weight.current_kg != null ? `Now ${formatWeight(s.weight.current_kg, unit)}` : 'No weigh-ins yet',
            },
            { label: 'Average water', value: `${(s.hydration.average_ml / 1000).toFixed(1)} L`, hint: `Goal met on ${s.hydration.days_target_met} days` },
            { label: 'Average intake', value: formatKcal(s.averages.calories), hint: target !== undefined ? `Target ${formatKcal(target)}` : undefined },
          ]
        : null,
      hasPlannedMeals: days.some((d) => d.meals_planned > 0),
      mealBars: days.map((d) => ({ key: d.date, label: d.label, value: d.meals_completed, goal: d.meals_planned })),
      waterBars: days.map((d) => ({ key: d.date, label: d.label, value: d.water_ml, goal: d.water_target_ml })),
      showEveryLabel: period === 'week',
    },
    actions: { setPeriod, retry: () => void summary.refetch() },
  };
}
