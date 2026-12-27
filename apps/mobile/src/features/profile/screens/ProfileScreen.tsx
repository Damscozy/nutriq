import { useMutation } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { exportMyData, pauseMyAccount } from '@/features/account/data';
import { SecurityCard } from '@/features/auth/components/SecurityCard';
import { useSignOut } from '@/features/auth/hooks';
import { useSessionStore } from '@/features/auth/stores/session-store';
import { SummaryCard } from '@/features/onboarding/components/Review';
import { answersFromProfile } from '@/features/onboarding/services/steps';
import { summarise } from '@/features/onboarding/services/summary';
import { useAnalyticsConsent, useSetAnalyticsConsent } from '@/services/analytics/hooks';
import { errorMessage } from '@/services/api/errors';
import { usePreferencesStore } from '@/stores/preferences-store';
import { SubscriptionSummary } from '@/features/subscriptions/components/SubscriptionSummary';
import { Sticker } from '@/components/ui/Sticker';
import { useTheme } from '@/theme';
import type { Profile, ThemePreference } from '@/types/api';
import { usePreferencesQuery, useProfile, useUpdateProfile } from '../hooks';

function Sections({ p }: { p: Profile }) {
  const { spacing } = useTheme();
  const prefs = usePreferencesQuery();
  const s = summarise(answersFromProfile(p, p.timezone));
  const edit = (section: string) => () => router.push(`/profile/${section}` as Href);
  const [restrictions, allergies] = s.restrictions;
  return (
    <View style={{ gap: spacing.md }}>
      <SummaryCard title="About you" rows={s.personal} onEdit={edit('personal')} />
      <SummaryCard title="Measurements" rows={s.measurements} onEdit={edit('measurements')} />
      <SummaryCard title="Goals" rows={s.goals} onEdit={edit('goals')} />
      <SummaryCard title="Activity" rows={s.activity} onEdit={edit('activity')} />
      <SummaryCard title="Food preferences" rows={s.preferences} onEdit={edit('preferences')} />
      <SummaryCard
        title="Favourite and avoided foods"
        rows={[
          { label: 'Favourites', value: `${prefs.data?.favourite_food_ids.length ?? 0} foods` },
          { label: 'Disliked', value: `${prefs.data?.disliked_food_ids.length ?? 0} foods` },
          { label: 'Avoiding', value: prefs.data?.excluded_ingredients.length ? prefs.data.excluded_ingredients.join(', ') : 'Nothing' },
        ]}
        onEdit={edit('foods')}
      />
      <SummaryCard title="Dietary restrictions" rows={[restrictions!]} onEdit={edit('restrictions')} />
      <SummaryCard
        title="Allergies"
        rows={[allergies!]}
        onEdit={edit('allergies')}
        status={p.allergy_status === 'unknown' ? { tone: 'warning', text: 'Tell us about allergies before generating a meal plan.' } : undefined}
      />
      <SummaryCard title="Meal routine" rows={s.routine} onEdit={edit('meal-routine')} />
      <SummaryCard title="Budget" rows={s.budget} onEdit={edit('budget')} />
    </View>
  );
}

export function ProfileScreen() {
  const { spacing } = useTheme();
  const user = useSessionStore((s) => s.user);
  const profile = useProfile();
  const update = useUpdateProfile();
  const signOut = useSignOut();
  const pause = useMutation({ mutationFn: pauseMyAccount });
  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const download = async () => {
    setExporting(true);
    setExportError(null);
    try {
      if ((await exportMyData()) === 'unavailable') setExportError('Sharing files isn’t available on this device.');
    } catch (e) {
      setExportError(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const askToSignOut = () =>
    Alert.alert('Sign out of NutriQ?', 'Your plans and logs are saved. Reminders on this phone stop until you sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut.mutate(undefined) },
    ]);

  const askToPause = () =>
    Alert.alert('Pause your account?', 'You are signed out everywhere and nothing is deleted. Sign in again to come back. A subscription keeps running until you cancel it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Pause', style: 'destructive', onPress: () => pause.mutate() },
    ]);

  const chooseTheme = (t: ThemePreference) => {
    setTheme(t);
    update.mutate({ theme: t });
  };

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text variant="h1" accessibilityRole="header">
            {user?.full_name || user?.first_name}
          </Text>
          <Text tone="secondary">{user?.email}</Text>
        </View>
        <Sticker name="person" size={80} tilt={4} />
      </View>
      {profile.isPending ? (
        <CardSkeleton />
      ) : profile.isError && !profile.data ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : profile.data ? (
        <Sections p={profile.data} />
      ) : null}
      <SubscriptionSummary />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Appearance</Text>
        <Text tone="secondary">System follows your phone’s own light or dark setting.</Text>
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          {(['light', 'dark', 'system'] as const).map((t) => (
            <Chip key={t} label={t === 'system' ? 'System' : t === 'light' ? 'Light' : 'Dark'} selected={theme === t} onPress={() => chooseTheme(t)} />
          ))}
        </View>
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Household</Text>
        <Text tone="secondary">Link accounts with the people you cook for and check foods for everyone.</Text>
        <Button title="Household" variant="secondary" onPress={() => router.push('/household')} />
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Food suggestions</Text>
        <Text tone="secondary">Foods picked for you, and what NutriQ has learned from your reactions.</Text>
        <Button title="See suggestions" variant="secondary" onPress={() => router.push('/recommendations')} />
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Region and units</Text>
        <Text tone="secondary">Country, currency, water units and date format.</Text>
        <Button title="Region and units" variant="secondary" onPress={() => router.push('/settings/region')} />
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Help and feedback</Text>
        <Text tone="secondary">Report a problem and we answer by email. You can also rate NutriQ or suggest an idea.</Text>
        <Button title="Get help" variant="secondary" onPress={() => router.push('/feedback')} />
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Notifications</Text>
        <Text tone="secondary">Meal and water reminders, quiet hours and read-aloud voice.</Text>
        <Button title="Notification preferences" variant="secondary" onPress={() => router.push('/settings/reminders')} />
        <Button title="App icon" variant="secondary" onPress={() => router.push('/settings/app-icon')} />
      </Card>
      <SecurityCard />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Your data</Text>
        <Text tone="secondary">Download everything NutriQ stores about you.</Text>
        <AnalyticsToggle />
        <Button title="Download my data" variant="secondary" loading={exporting} onPress={() => void download()} />
        <FormError message={exportError} />
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Account</Text>
        <Button title="Sign out" variant="secondary" loading={signOut.isPending && !confirmAll} onPress={askToSignOut} />
        {confirmAll ? (
          <View style={{ gap: spacing.sm }}>
            <Text>This signs you out on every phone and browser, including this one.</Text>
            <Button title="Yes, sign out everywhere" variant="danger" loading={signOut.isPending} onPress={() => signOut.mutate({ everywhere: true })} />
            <Button title="Cancel" variant="ghost" onPress={() => setConfirmAll(false)} />
          </View>
        ) : (
          <Button title="Sign out of all devices" variant="ghost" onPress={() => setConfirmAll(true)} />
        )}
        <Button title="Pause account" variant="ghost" loading={pause.isPending} onPress={askToPause} />
        <Button title="Delete account" variant="ghost" onPress={() => router.push('/settings/delete-account')} />
        <FormError message={signOut.error || pause.error ? errorMessage(signOut.error ?? pause.error) : null} />
      </Card>
    </Screen>
  );
}

/** Opt out of product analytics. Turning it off also deletes the usage events already collected. */
function AnalyticsToggle() {
  const { spacing } = useTheme();
  const consent = useAnalyticsConsent();
  const set = useSetAnalyticsConsent();
  const enabled = set.isPending ? set.variables : (consent.data?.enabled ?? true);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ flex: 1 }}>
        <Text>Share usage data</Text>
        <Text tone="secondary" variant="caption">
          Which screens and features you use, never your health or food data. Turning it off deletes what was collected.
        </Text>
      </View>
      <Switch
        accessibilityLabel="Share usage data"
        value={enabled}
        disabled={consent.isPending || set.isPending}
        onValueChange={(v) => set.mutate(v)}
      />
    </View>
  );
}
