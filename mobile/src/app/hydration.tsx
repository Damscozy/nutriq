import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { BarChart } from '@/components/charts/BarChart';
import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, Chip, ErrorState, Screen, Text, TextField } from '@/components/ui';
import { WaterCard } from '@/features/hydration/WaterCard';
import { useDeleteWater, useHydrationDay, useHydrationHistory, useHydrationRecommendation, useLogWater, useSetWaterTarget } from '@/features/hydration/hooks';
import { shortDay } from '@/features/plans/model';
import { errorMessage } from '@/services/api/errors';
import { useTheme } from '@/theme';
import { todayISO } from '@/utils/format';

const AMOUNTS = [150, 250, 330, 500, 750];

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function Hydration() {
  const { spacing, colors } = useTheme();
  const date = todayISO();
  const day = useHydrationDay(date);
  const history = useHydrationHistory(date, 7);
  const rec = useHydrationRecommendation();
  const log = useLogWater();
  const del = useDeleteWater(date);
  const setTarget = useSetWaterTarget();
  const [custom, setCustom] = useState('');
  const [targetText, setTargetText] = useState('');

  const customMl = Number(custom);
  const customValid = Number.isInteger(customMl) && customMl >= 10 && customMl <= 3000;
  const targetMl = Number(targetText);
  const targetValid = Number.isInteger(targetMl) && targetMl >= 500 && targetMl <= 6000;

  return (
    <Screen keyboard>
      <Stack.Screen options={{ headerShown: true, title: 'Water' }} />
      {day.isPending ? (
        <CardSkeleton />
      ) : day.isError ? (
        <ErrorState error={day.error} onRetry={() => void day.refetch()} />
      ) : (
        <WaterCard date={date} totalMl={day.data.total_ml} targetMl={day.data.target_ml} />
      )}

      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Log another amount</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {AMOUNTS.map((ml) => (
            <Chip key={ml} label={`${ml} ml`} onPress={() => void log(ml)} />
          ))}
        </View>
        <TextField label="Custom amount" value={custom} onChangeText={setCustom} keyboardType="number-pad" suffix="ml" hint="Between 10 and 3000 ml" />
        <Button
          title="Log water"
          variant="secondary"
          disabled={!customValid}
          onPress={() => {
            log(customMl);
            setCustom('');
          }}
        />
      </Card>

      {day.data && day.data.entries.length > 0 ? (
        <Card style={{ gap: spacing.xs }}>
          <Text variant="h2">Today</Text>
          {day.data.entries.map((e) => (
            <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.xs }}>
              <Text>
                {e.amount_ml} ml at {time(e.logged_at)}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${e.amount_ml} millilitres logged at ${time(e.logged_at)}`}
                hitSlop={12}
                onPress={() =>
                  Alert.alert('Remove this entry?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => del.mutate(e.id) },
                  ])
                }>
                <Text tone="error">Remove</Text>
              </Pressable>
            </View>
          ))}
          <FormError message={del.error ? errorMessage(del.error) : null} />
        </Card>
      ) : null}

      {history.data ? (
        <Card style={{ gap: spacing.sm }}>
          <Text variant="h2">Last 7 days</Text>
          <BarChart
            color={colors.water}
            format={(v) => `${Math.round(v)} ml`}
            bars={history.data.map((p) => ({ key: p.date, label: shortDay(p.date).weekday, value: p.total_ml, goal: p.target_ml }))}
          />
        </Card>
      ) : null}

      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Daily goal</Text>
        {rec.data ? (
          <>
            <Text>Suggested for you: {(rec.data.recommended_ml / 1000).toFixed(1)} litres a day.</Text>
            {rec.data.rationale.map((r) => (
              <Text key={r} variant="caption" tone="secondary">
                • {r}
              </Text>
            ))}
            <Text variant="caption" tone="secondary">
              {rec.data.disclaimer}
            </Text>
          </>
        ) : rec.isError ? (
          <Text tone="secondary">{errorMessage(rec.error)}</Text>
        ) : null}
        <TextField
          label="Your goal"
          value={targetText}
          onChangeText={setTargetText}
          keyboardType="number-pad"
          suffix="ml"
          placeholder={day.data ? String(day.data.target_ml) : undefined}
          hint="Between 500 and 6000 ml"
        />
        <FormError message={setTarget.error ? errorMessage(setTarget.error) : null} />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {rec.data ? (
            <View style={{ flex: 1 }}>
              <Button title="Use suggestion" variant="ghost" loading={setTarget.isPending} onPress={() => setTarget.mutate(rec.data.recommended_ml)} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Button
              title="Save goal"
              disabled={!targetValid}
              loading={setTarget.isPending}
              onPress={() => setTarget.mutate(targetMl, { onSuccess: () => setTargetText('') })}
            />
          </View>
        </View>
      </Card>
    </Screen>
  );
}
