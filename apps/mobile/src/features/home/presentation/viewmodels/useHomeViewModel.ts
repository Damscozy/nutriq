import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { useAppFeature } from '@/features/experiments/presentation/queries';
import { consumedFrom, nextMeal } from '@/features/plans/domain/models/plan';
import { useDashboard, useMealAction } from '@/features/plans/presentation/queries';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useOutboxStore } from '@/services/outbox/outbox';
import { longDate } from '@/utils/dates';
import { greetingFor, hhmm, todayISO } from '@/utils/format';

const STUCK_AFTER_MS = 2000;

/** Changes not sent yet. Most sync at once, so only the ones that do not are counted, or the page would jump on every tap. */
function useStuckChanges(): number {
  const pending = useOutboxStore((s) => s.items.length);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStuck(pending > 0), pending > 0 ? STUCK_AFTER_MS : 0);
    return () => clearTimeout(timer);
  }, [pending]);
  return stuck ? pending : 0;
}

export function useHomeViewModel() {
  const user = useSessionStore((s) => s.user);
  const date = todayISO();
  const dash = useDashboard(date);
  const { refreshing, refresh } = usePullToRefresh(dash.refetch);
  const act = useMealAction();
  const stuckChanges = useStuckChanges();
  const rejected = useOutboxStore((s) => s.rejected);
  const dismissRejected = useOutboxStore((s) => s.dismissRejected);
  const showAssistant = useAppFeature('assistant');
  const showSuggestions = useAppFeature('recommendations');
  const data = dash.data;
  const meals = data?.meals ?? [];
  const upcoming = nextMeal(meals, true, hhmm());
  const targets = data && data.targets.method !== 'incomplete_profile' ? data.targets : null;
  return {
    state: {
      date,
      dateLabel: longDate(date),
      greeting: `${greetingFor()}, ${data?.first_name ?? user?.first_name}`,
      firstName: user?.first_name,
      stuckChanges,
      rejectedMessage: rejected[0]?.message ?? null,
      hasRejected: rejected.length > 0,
      loading: dash.isPending,
      refreshing,
      error: dash.isError && !data ? dash.error : null,
      dashboard: data,
      /** Null until the profile has what daily targets need. */
      targets,
      /** Worked out here so meals marked eaten offline show immediately. */
      consumed: consumedFrom(meals),
      upcoming,
      otherMeals: meals.filter((m) => m.id !== upcoming?.id),
      eatenCount: meals.filter((m) => m.status === 'completed').length,
      weekEaten: data?.week.days.some((d) => d.planned > 0) ? Math.round(data.week.adherence_rate * 100) : null,
      note: targets?.notes.at(-1),
      showAssistant,
      showSuggestions,
    },
    actions: {
      refresh,
      dismissRejected,
      complete: (id: string) => act(id, 'complete'),
      skip: (id: string) => act(id, 'skip'),
      openMeal: (id: string) => router.push(`/meal/${id}`),
      openPlan: (id: string) => router.push(`/plan/${id}`),
      createPlan: () => router.push('/plan/generate'),
      openFoods: () => router.push('/foods'),
      openWater: () => router.push('/hydration'),
      openRecommendations: () => router.push('/recommendations'),
      openAssistant: () => router.navigate('/assistant'),
    },
  };
}
