import { View } from 'react-native';

import { BarChart } from '@/components/charts/BarChart';
import { Card, CardSkeleton, Chip, ErrorState, Screen, SectionCard, Stat, Text, Wrap } from '@/components/ui';
import { Pop, Title } from '@/components/ui/motion';
import { Sticker } from '@/components/ui/Sticker';
import { UpgradePrompt } from '@/features/subscriptions/presentation/components/UpgradePrompt';
import { useTheme } from '@/theme';

import { Insights } from '../components/Insights';
import { WeightLog } from '../components/WeightLog';
import { useProgressViewModel } from '../viewmodels/useProgressViewModel';

export function ProgressScreen() {
  const { spacing, colors, fields } = useTheme();
  const { state, actions } = useProgressViewModel();
  const { period, stats } = state;

  return (
    <Screen edges={['top']} keyboard>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Title>Progress</Title>
        <Pop order={2}>
          <Sticker name="chart" size={72} tilt={6} />
        </Pop>
      </View>
      <Wrap>
        <Chip label="Last 7 days" selected={period === 'week'} onPress={() => actions.setPeriod('week')} />
        <Chip label="Last 30 days" selected={period === 'month'} onPress={() => actions.setPeriod('month')} />
      </Wrap>

      {state.loading ? (
        <CardSkeleton />
      ) : state.needsUpgrade ? (
        <UpgradePrompt
          trigger="progress_reports"
          title="Monthly progress reports"
          message="See 30 days of meals, water and weight together. Monthly reports are part of NutriQ Premium. Your weekly report stays free."
        />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={actions.retry} />
      ) : stats ? (
        <>
          <Card style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, backgroundColor: fields.sky }}>
            {stats.map((x) => (
              <Stat key={x.label} {...x} />
            ))}
          </Card>

          {state.hasPlannedMeals ? (
            <SectionCard title="Meals eaten per day">
              <BarChart
                color={colors.primary}
                showEveryLabel={state.showEveryLabel}
                bars={state.mealBars}
              />
            </SectionCard>
          ) : (
            <Card>
              <Text tone="secondary">Activate a meal plan and mark meals as eaten to see your adherence here.</Text>
            </Card>
          )}

          <SectionCard title="Water per day">
            <BarChart
              color={colors.water}
              showEveryLabel={state.showEveryLabel}
              format={(v) => `${Math.round(v)} ml`}
              bars={state.waterBars}
            />
          </SectionCard>
        </>
      ) : null}

      <WeightLog unit={state.unit} />
      <Insights period={period} />
    </Screen>
  );
}
