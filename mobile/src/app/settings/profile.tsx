import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, CardSkeleton, Card, Chip, ErrorState, Screen, Text, TextField } from '@/components/ui';
import { ACTIVITY_LEVELS, GOALS } from '@/constants/labels';
import { useProfile, useUpdateProfile } from '@/features/profile/hooks';
import { errorMessage } from '@/services/api/errors';
import { useTheme } from '@/theme';
import type { ActivityLevel, BudgetPeriod, Goal, Profile, ProfilePatch } from '@/types/api';
import { kgToLb, lbToKg } from '@/utils/units';

/** Edits the details that drive nutrition targets. Restriction changes (diet, allergies) live in preferences. */
export default function EditProfile() {
  const profile = useProfile();
  if (!profile.data) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Edit details' }} />
        {profile.isError ? <ErrorState error={profile.error} onRetry={() => void profile.refetch()} /> : <CardSkeleton />}
      </Screen>
    );
  }
  return <ProfileForm p={profile.data} />;
}

function ProfileForm({ p }: { p: Profile }) {
  const { spacing } = useTheme();
  const update = useUpdateProfile();
  const imperial = p.unit_system === 'imperial';
  const [goal, setGoal] = useState<Goal | null>(p.goal);
  const [activity, setActivity] = useState<ActivityLevel | null>(p.activity_level);
  const [height, setHeight] = useState(p.height_cm ? String(Math.round(p.height_cm)) : '');
  const [target, setTarget] = useState(p.target_weight_kg ? String(imperial ? kgToLb(p.target_weight_kg) : p.target_weight_kg) : '');
  const [budget, setBudget] = useState(p.budget_amount ? String(p.budget_amount) : '');
  const [period, setPeriod] = useState<BudgetPeriod>(p.budget_period ?? 'daily');

  const heightCm = Number(height);
  const targetN = Number(target.replace(',', '.'));
  const targetKg = target ? (imperial ? lbToKg(targetN) : targetN) : null;
  const budgetN = budget ? Number(budget) : null;
  const errors = {
    height: height && !(heightCm >= 50 && heightCm <= 272) ? 'Enter a height between 50 and 272 cm' : undefined,
    target: targetKg !== null && !(targetKg >= 20 && targetKg <= 400) ? 'Enter a realistic target weight' : undefined,
    budget: budgetN !== null && !(budgetN > 0) ? 'Enter an amount greater than zero, or leave it empty' : undefined,
  };
  const valid = !errors.height && !errors.target && !errors.budget;

  const submit = () => {
    const patch: ProfilePatch = {
      goal,
      activity_level: activity,
      height_cm: height ? heightCm : null,
      target_weight_kg: targetKg,
      budget_amount: budgetN,
      budget_period: budgetN !== null ? period : null,
    };
    update.mutate(patch, {
      onSuccess: ({ plans_flagged }) => {
        if (plans_flagged.length > 0) {
          Alert.alert('Plan needs a check', 'Your active plan no longer matches your details. Review it from My Plan.', [{ text: 'OK', onPress: () => router.back() }]);
        } else {
          router.back();
        }
      },
    });
  };

  return (
    <Screen keyboard footer={<Button title="Save" disabled={!valid} loading={update.isPending} onPress={submit} />}>
      <Stack.Screen options={{ headerShown: true, title: 'Edit details' }} />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Goal</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {GOALS.map((g) => (
            <Chip key={g.value} label={g.label} selected={goal === g.value} onPress={() => setGoal(g.value)} />
          ))}
        </View>
        <Text variant="h2">Activity</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {ACTIVITY_LEVELS.map((a) => (
            <Chip key={a.value} label={a.label} selected={activity === a.value} onPress={() => setActivity(a.value)} />
          ))}
        </View>
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <TextField label="Height" value={height} onChangeText={setHeight} keyboardType="number-pad" suffix="cm" error={errors.height} />
        <TextField
          label="Target weight"
          value={target}
          onChangeText={setTarget}
          keyboardType="decimal-pad"
          suffix={imperial ? 'lb' : 'kg'}
          error={errors.target}
          hint="Log your current weight from the Progress tab."
        />
        <TextField label={`Food budget (${p.currency})`} value={budget} onChangeText={setBudget} keyboardType="number-pad" error={errors.budget} />
        {budget ? (
          <View style={{ flexDirection: 'row', gap: spacing.xs }}>
            <Chip label="Per day" selected={period === 'daily'} onPress={() => setPeriod('daily')} />
            <Chip label="Per week" selected={period === 'weekly'} onPress={() => setPeriod('weekly')} />
          </View>
        ) : null}
      </Card>
      <FormError message={update.error ? errorMessage(update.error) : null} />
    </Screen>
  );
}
