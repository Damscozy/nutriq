import { Alert, View } from 'react-native';

import { Button, Card, CardSkeleton, Chip, ErrorState, Screen, Text } from '@/components/ui';
import { ACTIVITY_LEVELS, DIETS, GOALS, labelFor } from '@/constants/labels';
import { usePreferencesQuery, useProfile, useUpdateProfile } from '@/features/profile/hooks';
import { usePreferencesStore } from '@/stores/preferences-store';
import { useSessionStore } from '@/stores/session-store';
import { useTheme } from '@/theme';
import type { ThemePreference, UnitSystem } from '@/types/api';
import { formatMoney } from '@/utils/format';
import { formatHeight, formatWeight } from '@/utils/units';

function Row({ label, value }: { label: string; value: string }) {
  const { spacing, colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderColor: colors.border }}>
      <Text tone="secondary">{label}</Text>
      <Text style={{ flexShrink: 1 }} align="right">
        {value}
      </Text>
    </View>
  );
}

export default function Profile() {
  const { spacing } = useTheme();
  const user = useSessionStore((s) => s.user);
  const signOut = useSessionStore((s) => s.signOut);
  const profile = useProfile();
  const prefs = usePreferencesQuery();
  const update = useUpdateProfile();
  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const p = profile.data;

  const chooseTheme = (t: ThemePreference) => {
    setTheme(t);
    update.mutate({ theme: t });
  };
  const chooseUnits = (u: UnitSystem) => update.mutate({ unit_system: u });

  return (
    <Screen edges={['top']}>
      <View>
        <Text variant="h1" accessibilityRole="header">
          {user?.first_name}
        </Text>
        <Text tone="secondary">{user?.email}</Text>
      </View>
      {profile.isPending ? (
        <CardSkeleton />
      ) : profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : p ? (
        <Card>
          <Text variant="h2">Your details</Text>
          <Row label="Goal" value={labelFor(GOALS, p.goal)} />
          <Row label="Diet" value={p.diet_type === 'other' ? (p.diet_type_other ?? 'Other') : labelFor(DIETS, p.diet_type)} />
          <Row label="Height" value={formatHeight(p.height_cm, p.unit_system)} />
          <Row label="Weight" value={formatWeight(p.weight_kg, p.unit_system)} />
          <Row label="Activity" value={labelFor(ACTIVITY_LEVELS, p.activity_level)} />
          <Row
            label="Budget"
            value={p.budget_amount && p.budget_period ? `${formatMoney(p.budget_amount, p.currency)} / ${p.budget_period === 'daily' ? 'day' : 'week'}` : 'Not set'}
          />
          <Row label="Allergies" value={prefs.data?.allergies.length ? prefs.data.allergies.join(', ') : 'None'} />
          <Row label="Avoiding" value={prefs.data?.excluded_ingredients.length ? prefs.data.excluded_ingredients.join(', ') : 'Nothing'} />
        </Card>
      ) : null}
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Appearance</Text>
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          {(['system', 'light', 'dark'] as const).map((t) => (
            <Chip key={t} label={t === 'system' ? 'Match device' : t === 'light' ? 'Light' : 'Dark'} selected={theme === t} onPress={() => chooseTheme(t)} />
          ))}
        </View>
        <Text variant="bodyStrong">Units</Text>
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          <Chip label="Metric" selected={p?.unit_system === 'metric'} onPress={() => chooseUnits('metric')} />
          <Chip label="Imperial" selected={p?.unit_system === 'imperial'} onPress={() => chooseUnits('imperial')} />
        </View>
      </Card>
      <Button
        title="Sign out"
        variant="ghost"
        onPress={() =>
          Alert.alert('Sign out?', 'You can sign back in at any time.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
          ])
        }
      />
    </Screen>
  );
}
