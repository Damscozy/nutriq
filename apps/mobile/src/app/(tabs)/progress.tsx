import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { BarChart } from '@/components/charts/BarChart';
import { LineChart } from '@/components/charts/LineChart';
import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, Chip, ErrorState, Screen, Text, TextField } from '@/components/ui';
import { Sticker } from '@/components/ui/Sticker';
import { parseISODate, shortDay } from '@/features/plans/model';
import { useAssistantStatus, useProfile, useTargets } from '@/features/profile/hooks';
import { UpgradePrompt } from '@/features/subscriptions/components/UpgradePrompt';
import { useSubscription } from '@/features/subscriptions/hooks/useSubscription';
import { upgradeTriggerFor } from '@/features/subscriptions/utils/upgradeErrors';
import { useDeleteWeight, useInsights, useLogWeight, usePendingWeights, useProgressSummary, useWeights, type Period } from '@/features/progress/hooks';
import { errorMessage } from '@/services/api/errors';
import { useTheme } from '@/theme';
import type { WeightUnit } from '@/types/api';
import { formatKcal, todayISO } from '@/utils/format';
import { formatWeight, kgToLb, lbToKg, round1 } from '@/utils/units';

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 130 }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="stat">{value}</Text>
      {hint ? (
        <Text variant="caption" tone="secondary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

function signedWeight(kg: number, unit: WeightUnit): string {
  const v = unit === 'lb' ? kgToLb(kg) : round1(kg);
  return `${v > 0 ? '+' : ''}${v} ${unit}`;
}

function WeightLog({ unit }: { unit: WeightUnit }) {
  const { spacing, colors } = useTheme();
  const today = todayISO();
  const weights = useWeights(today);
  const pending = usePendingWeights();
  const logWeight = useLogWeight();
  const del = useDeleteWeight();
  const profile = useProfile();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const n = Number(text.replace(',', '.'));
  const kg = unit === 'lb' ? lbToKg(n) : n;
  const valid = Number.isFinite(n) && kg >= 20 && kg <= 400;

  const entries = [
    ...(weights.data ?? []).map((w) => ({ id: w.id, kg: w.weight_kg, at: w.recorded_at, note: w.note, pending: false })),
    ...pending.map((p) => ({ id: p.client_id, kg: p.weight_kg, at: p.recorded_at, note: p.note ?? null, pending: true })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">Weight</Text>
      {entries.length > 1 ? (
        <LineChart
          color={colors.primary}
          target={profile.data?.target_weight_kg ?? null}
          points={entries.map((e) => ({ x: new Date(e.at).getTime(), y: e.kg }))}
          label={`Weight trend from ${formatWeight(entries[0]!.kg, unit)} to ${formatWeight(entries[entries.length - 1]!.kg, unit)}`}
        />
      ) : (
        <Text tone="secondary">Log your weight regularly (for example once a week, same time of day) to see a trend.</Text>
      )}
      <TextField label="Today's weight" value={text} onChangeText={setText} keyboardType="decimal-pad" suffix={unit} />
      <TextField label="Note (optional)" value={note} onChangeText={setNote} maxLength={200} />
      <Button
        title="Log weight"
        disabled={!valid}
        onPress={() => {
          logWeight(round1(kg), note);
          setText('');
          setNote('');
        }}
      />
      {weights.isError ? <ErrorState error={weights.error} onRetry={() => void weights.refetch()} /> : null}
      {entries
        .slice(-5)
        .reverse()
        .map((e) => (
          <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Text>
                {formatWeight(e.kg, unit)} · {new Date(e.at).toLocaleDateString()}
              </Text>
              {e.note ? (
                <Text variant="caption" tone="secondary">
                  {e.note}
                </Text>
              ) : null}
            </View>
            {e.pending ? (
              <Text variant="caption" tone="secondary">
                Waiting to sync
              </Text>
            ) : (
              <Pressable
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={`Remove weight entry ${formatWeight(e.kg, unit)}`}
                onPress={() =>
                  Alert.alert('Remove this weight entry?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => del.mutate(e.id) },
                  ])
                }>
                <Text tone="error">Remove</Text>
              </Pressable>
            )}
          </View>
        ))}
      <FormError message={del.error ? errorMessage(del.error) : null} />
    </Card>
  );
}

function Insights({ period }: { period: Period }) {
  const { spacing } = useTheme();
  const ai = useAssistantStatus();
  const insights = useInsights();
  const sub = useSubscription();
  if (ai.data && !ai.data.configured) {
    return (
      <Card style={{ gap: spacing.xs }}>
        <Text variant="h2">AI insights</Text>
        <Text tone="secondary">AI insights are not available on this server yet. Your numbers above are still calculated from your logs.</Text>
      </Card>
    );
  }
  const locked = (sub.status && !sub.hasEntitlement('nutrition_insights')) || upgradeTriggerFor(insights.error) === 'progress_insights';
  if (locked) {
    return (
      <UpgradePrompt
        trigger="progress_insights"
        title="AI insights"
        message="Get a short personal reading of your meals, water and weight. Included with NutriQ Plus and Premium."
      />
    );
  }
  if (period === 'month' && upgradeTriggerFor(insights.error) === 'progress_reports') {
    return <UpgradePrompt trigger="progress_reports" title="Monthly insights" message="Month-long insights are part of NutriQ Premium." />;
  }
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">AI insights</Text>
      {insights.data ? (
        <>
          <Text>{insights.data.summary}</Text>
          {insights.data.observations.map((o) => (
            <Text key={o}>• {o}</Text>
          ))}
          <Text variant="caption" tone="secondary">
            {insights.data.disclaimer}
          </Text>
        </>
      ) : (
        <Text tone="secondary">Get a short reading of your {period === 'week' ? 'week' : 'month'}: patterns in meals, water and weight.</Text>
      )}
      <FormError message={insights.error ? errorMessage(insights.error) : null} />
      <Button title={insights.data ? 'Refresh insights' : 'Get insights'} variant="secondary" loading={insights.isPending} onPress={() => insights.mutate(period)} />
    </Card>
  );
}

export default function Progress() {
  const { spacing, colors, fields } = useTheme();
  const [period, setPeriod] = useState<Period>('week');
  const today = todayISO();
  const summary = useProgressSummary(period, today);
  const profile = useProfile();
  const targets = useTargets();
  const unit = profile.data?.weight_unit ?? 'kg';
  const s = summary.data;

  return (
    <Screen edges={['top']} keyboard>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="h1" accessibilityRole="header">
          Progress
        </Text>
        <Sticker name="chart" size={72} tilt={6} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Chip label="Last 7 days" selected={period === 'week'} onPress={() => setPeriod('week')} />
        <Chip label="Last 30 days" selected={period === 'month'} onPress={() => setPeriod('month')} />
      </View>

      {summary.isPending ? (
        <CardSkeleton />
      ) : summary.isError && upgradeTriggerFor(summary.error) ? (
        <UpgradePrompt
          trigger="progress_reports"
          title="Monthly progress reports"
          message="See 30 days of meals, water and weight together. Monthly reports are part of NutriQ Premium. Your weekly report stays free."
        />
      ) : summary.isError ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : s ? (
        <>
          <Card style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, backgroundColor: fields.sky }}>
            <Stat
              label="Meals eaten"
              value={s.adherence.planned > 0 ? `${Math.round(s.adherence.rate * 100)}%` : '—'}
              hint={`${s.adherence.completed} of ${s.adherence.planned} planned`}
            />
            <Stat
              label="Weight change"
              value={s.weight.change_kg != null ? signedWeight(s.weight.change_kg, unit) : '—'}
              hint={s.weight.current_kg != null ? `Now ${formatWeight(s.weight.current_kg, unit)}` : 'No weigh-ins yet'}
            />
            <Stat label="Average water" value={`${(s.hydration.average_ml / 1000).toFixed(1)} L`} hint={`Goal met on ${s.hydration.days_target_met} days`} />
            <Stat
              label="Average intake"
              value={formatKcal(s.averages.calories)}
              hint={targets.data ? `Target ${formatKcal(targets.data.calories)}` : undefined}
            />
          </Card>

          {s.days.some((d) => d.meals_planned > 0) ? (
            <Card style={{ gap: spacing.sm }}>
              <Text variant="h2">Meals eaten per day</Text>
              <BarChart
                color={colors.primary}
                showEveryLabel={period === 'week'}
                bars={s.days.map((d) => ({
                  key: d.date,
                  label: period === 'week' ? shortDay(d.date).weekday : String(parseISODate(d.date).getDate()),
                  value: d.meals_completed,
                  goal: d.meals_planned,
                }))}
              />
            </Card>
          ) : (
            <Card>
              <Text tone="secondary">Activate a meal plan and mark meals as eaten to see your adherence here.</Text>
            </Card>
          )}

          <Card style={{ gap: spacing.sm }}>
            <Text variant="h2">Water per day</Text>
            <BarChart
              color={colors.water}
              showEveryLabel={period === 'week'}
              format={(v) => `${Math.round(v)} ml`}
              bars={s.days.map((d) => ({
                key: d.date,
                label: period === 'week' ? shortDay(d.date).weekday : String(parseISODate(d.date).getDate()),
                value: d.water_ml,
                goal: d.water_target_ml,
              }))}
            />
          </Card>
        </>
      ) : null}

      <WeightLog unit={unit} />
      <Insights period={period} />
    </Screen>
  );
}
