import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, CardSkeleton, EmptyState, ErrorState, Screen, Text } from '@/components/ui';
import { DayStrip, MealCard, Pill, SourceBadge } from '@/features/plans/components';
import { useActivePlan, useMealAction, usePlans } from '@/features/plans/hooks';
import { parseISODate, PLAN_STATUS_LABELS, shortDay } from '@/features/plans/model';
import { useTheme } from '@/theme';
import { todayISO } from '@/utils/format';

export default function Plan() {
  const { fields, spacing } = useTheme();
  const active = useActivePlan();
  const others = usePlans();
  const act = useMealAction();
  const today = todayISO();
  const plan = active.data;
  const days = useMemo(() => (plan ? plan.days.map((d) => ({ date: d.date, ...shortDay(d.date) })) : []), [plan]);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? (days.find((d) => d.date >= today)?.date || days[0]?.date || today);
  const day = plan?.days.find((d) => d.date === selected);
  // A long (monthly) plan shows a rolling two-week window starting today.
  const visibleDays = days.filter((d) => d.date >= today).slice(0, 14);
  const doneDates = useMemo(
    () => (plan ? plan.days.filter((d) => d.date < today && d.meals.length > 0 && d.meals.every((m) => m.status === 'completed')).map((d) => d.date) : []),
    [plan, today],
  );
  const selectedLabel = parseISODate(selected).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const pendingPlans = (others.data ?? []).filter((p) => p.status === 'draft' || p.status === 'needs_revalidation');

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          My meals
        </Text>
        <Button title="New plan" size="sm" fullWidth={false} variant="secondary" onPress={() => router.push('/plan/generate')} />
      </View>

      {pendingPlans.map((p) => (
        <Card key={p.id} onPress={() => router.push(`/plan/${p.id}`)} accessibilityLabel={`${p.title}, ${PLAN_STATUS_LABELS[p.status]}`} style={{ gap: spacing.xs }}>
          <Pill label={PLAN_STATUS_LABELS[p.status]} tone={p.status === 'draft' ? 'info' : 'warning'} />
          <Text variant="bodyStrong">{p.title}</Text>
          <Text variant="caption" tone="primary">
            Open to review →
          </Text>
        </Card>
      ))}

      {active.isPending ? (
        <CardSkeleton />
      ) : active.isError && !plan ? (
        <ErrorState error={active.error} onRetry={() => void active.refetch()} />
      ) : !plan ? (
        <Card>
          <EmptyState
            sticker="calendar"
            title="No active plan"
            message="Generate a daily, weekly or monthly plan from foods that fit your diet, allergies and budget. You review every meal before it goes live."
            actionLabel="Create a meal plan"
            onAction={() => router.push('/plan/generate')}
          />
        </Card>
      ) : (
        <>
          <Card onPress={() => router.push(`/plan/${plan.id}`)} accessibilityLabel={`Plan details: ${plan.title}`} style={{ gap: spacing.xs, backgroundColor: fields.leaf }}>
            <SourceBadge source={plan.source} />
            <Text variant="bodyStrong">{plan.title}</Text>
            <Text variant="caption" tone="secondary">
              Daily target {Math.round(plan.targets.calories)} kcal · {Math.round(plan.targets.protein_g)} g protein
            </Text>
          </Card>
          <Text variant="h2">
            <Text variant="h2" tone="primary">
              {selected === today ? 'Today, ' : `${shortDay(selected).weekday}, `}
            </Text>
            {selectedLabel}
          </Text>
          <DayStrip days={visibleDays.length > 0 ? visibleDays : days.slice(-7)} selected={selected} onSelect={setPicked} doneDates={doneDates} />
          {day ? (
            <>
              <Text variant="caption" tone="secondary">
                {Math.round(day.totals.calories)} kcal planned · P {Math.round(day.totals.protein_g)} g · C {Math.round(day.totals.carbs_g)} g · F{' '}
                {Math.round(day.totals.fat_g)} g
              </Text>
              {day.meals.map((m) => (
                <MealCard
                  key={m.id}
                  meal={m}
                  onPress={() => router.push(`/meal/${m.id}`)}
                  onComplete={m.date <= today ? () => act(m.id, 'complete') : undefined}
                  onSkip={m.date <= today ? () => act(m.id, 'skip') : undefined}
                />
              ))}
            </>
          ) : (
            <Text tone="secondary">This plan has no meals on the selected day.</Text>
          )}
        </>
      )}
    </Screen>
  );
}
