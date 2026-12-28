import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { BarChart } from '@/components/charts/BarChart';
import { FormError } from '@/components/forms/FormError';
import { BottomSheet, Button, ButtonRow, Card, CardSkeleton, Chip, ErrorState, Pill, Screen, SectionCard, Text, Wrap } from '@/components/ui';
import { Dial } from '@/components/ui/Dial';
import { Mascot } from '@/components/ui/Mascot';
import { RollingNumber, useGlide } from '@/components/ui/motion';
import { Sticker } from '@/components/ui/Sticker';
import { useTheme } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';

import { DRINK_LIMITS, GOAL_LIMITS } from '../../domain/usecases/hydration';
import { useHydrationViewModel } from '../viewmodels/useHydrationViewModel';

const grouped = (ml: number) => ml.toLocaleString();
const QUICK = [250, 500];
const AMOUNTS = [150, 250, 330, 500, 750];

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
}

/** How much was drunk today, with Rodo beside it. */
function Today({ total, target }: { total: number; target: number }) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ flex: 1, gap: spacing.xs }} accessible accessibilityRole="header" accessibilityLabel={`Water today: ${total} of ${target} millilitres`}>
        <Text variant="bodyStrong">Water today</Text>
        <RollingNumber value={total} variant={tight ? 'display' : 'hero'} maxFontSizeMultiplier={1} />
        <Pill label={`of ${target.toLocaleString()} ml`} />
      </View>
      <Mascot size={128} mood={total > 0 ? 'happy' : 'calm'} reactTo={total} />
    </View>
  );
}

/** Adds a drink. The card fills up with the day's goal. */
function AddWater({ share, onAdd, onOther }: { share: number; onAdd: (ml: number) => void; onOther: () => void }) {
  const { spacing, fields } = useTheme();
  const glide = useGlide('height');
  return (
    <Card style={{ gap: spacing.md, overflow: 'hidden' }}>
      <Animated.View style={[glide, { position: 'absolute', left: 0, right: 0, bottom: 0, height: `${share * 100}%`, backgroundColor: fields.sky }]} />
      <Text variant="h2">Add a drink</Text>
      <ButtonRow>
        {QUICK.map((ml) => (
          <Button key={ml} title={`+ ${ml} ml`} accessibilityLabel={`Log ${ml} millilitres of water`} onPress={() => onAdd(ml)} />
        ))}
      </ButtonRow>
      <Button title="Another amount" variant="secondary" onPress={onOther} />
    </Card>
  );
}

export function HydrationScreen() {
  const { spacing, colors } = useTheme();
  const { state, actions } = useHydrationViewModel();
  const { day, suggestion } = state;

  return (
    <Screen>
      {state.loading ? (
        <CardSkeleton />
      ) : day ? (
        <>
          <Today total={state.total} target={day.target_ml} />
          <AddWater share={state.share} onAdd={actions.log} onOther={actions.openAmount} />
        </>
      ) : (
        <ErrorState error={state.error} onRetry={actions.retry} />
      )}

      {day && day.entries.length > 0 ? (
        <SectionCard title="Today">
          {day.entries.map((e) => (
            <View key={e.id} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: spacing.sm, paddingVertical: spacing.xs }}>
              <Text>
                {e.amount_ml} ml at {time(e.logged_at)}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${e.amount_ml} millilitres logged at ${time(e.logged_at)}`}
                hitSlop={12}
                onPress={() => actions.removeEntry(e.id)}>
                <Text tone="error">Remove</Text>
              </Pressable>
            </View>
          ))}
          <FormError message={state.deleteError} />
        </SectionCard>
      ) : null}

      {state.week ? (
        <SectionCard title="Last 7 days">
          <BarChart
            color={colors.water}
            format={(v) => `${Math.round(v)} ml`}
            bars={state.week}
          />
        </SectionCard>
      ) : null}

      {day ? (
        <SectionCard title="Daily goal">
          <Text variant="display">{day.target_ml.toLocaleString()} ml</Text>
          {suggestion ? (
            <>
              <Text>Suggested for you: {(suggestion.recommended_ml / 1000).toFixed(1)} litres a day.</Text>
              {suggestion.rationale.map((r) => (
                <Text key={r} variant="caption" tone="secondary">
                  • {r}
                </Text>
              ))}
              <Text variant="caption" tone="secondary">
                {suggestion.disclaimer}
              </Text>
            </>
          ) : state.suggestionError ? (
            <Text tone="secondary">{state.suggestionError}</Text>
          ) : null}
          <Button title="Change my goal" variant="secondary" onPress={actions.openGoal} />
        </SectionCard>
      ) : null}

      {state.sheet === 'amount' ? (
        <BottomSheet visible onClose={actions.closeSheet} title="Add a drink" stands={<Sticker name="water" size={84} />} footer={<Button title={`Add ${state.amount} ml`} onPress={actions.addAmount} />}>
          <Wrap>
            {AMOUNTS.map((ml) => (
              <Chip key={ml} label={`${ml} ml`} selected={state.amount === ml} onPress={() => actions.setAmount(ml)} />
            ))}
          </Wrap>
          <Dial label="Amount" unit="ml" required value={state.amount} start={state.amount} {...DRINK_LIMITS} step={10} format={grouped} onChange={actions.setAmount} />
        </BottomSheet>
      ) : null}
      {state.sheet === 'goal' ? (
        <BottomSheet
          visible
          onClose={actions.closeSheet}
          title="Your daily goal"
          stands={<Sticker name="target" size={84} />}
          footer={
            <>
              <FormError message={state.goalError} />
              <Button title="Save goal" loading={state.savingGoal} onPress={actions.saveGoal} />
            </>
          }>
          <Dial label="Goal" unit="ml" required value={state.goal} start={state.goal} {...GOAL_LIMITS} step={50} format={grouped} onChange={actions.setGoal} />
          {suggestion && !state.goalIsSuggestion ? (
            <Button title={`Use the suggestion, ${(suggestion.recommended_ml / 1000).toFixed(1)} litres`} variant="secondary" onPress={actions.useSuggestion} />
          ) : null}
        </BottomSheet>
      ) : null}
    </Screen>
  );
}
