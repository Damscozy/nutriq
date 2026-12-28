import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { confirm } from '@/components/ui/ConfirmSheet';
import { ListRow, ListSection } from '@/components/ui/List';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { DeleteAccountSheet } from '@/features/account/presentation/components/DeleteAccountSheet';
import { exportMyData, pauseMyAccount } from '@/features/account/data/datasources/exportFile';
import { SecurityCard } from '@/features/auth/presentation/components/SecurityCard';
import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { answersFromProfile } from '@/features/onboarding/domain/usecases/steps';
import { summarise, type SummaryRow } from '@/features/onboarding/domain/usecases/summary';
import { useAnalyticsConsent, useSetAnalyticsConsent } from '@/services/analytics/hooks';
import { errorMessage } from '@/core/domain/errors';
import { useAppUpdate } from '@/services/updates/ota';
import { usePreferencesStore } from '@/stores/preferences-store';
import { SubscriptionSummary } from '@/features/subscriptions/presentation/components/SubscriptionSummary';
import { Sticker } from '@/components/ui/Sticker';
import { useTheme } from '@/theme';
import type { Profile, ThemePreference } from '@/types/api';
import { usePreferencesQuery, useProfile, useUpdateProfile } from '../queries';

const values = (rows: SummaryRow[]) => rows.map((r) => r.value).join(' · ');

function Sections({ p }: { p: Profile }) {
  const prefs = usePreferencesQuery();
  const s = summarise(answersFromProfile(p, p.timezone));
  const edit = (section: string) => () => router.push(`/profile/${section}` as Href);
  const [restrictions, allergies] = s.restrictions;
  const count = (n = 0) => (n === 1 ? '1 food' : `${n} foods`);
  const unanswered = p.allergy_status === 'unknown';
  return (
    <>
      <ListSection title="About you">
        {/* The name is at the top of the page. */}
        <ListRow icon="person" field="peach" title="Personal details" subtitle={values(s.personal.slice(1, 4))} onPress={edit('personal')} />
        <ListRow icon="scale" field="lilac" title="Measurements" subtitle={s.measurements.map((r) => `${r.label} ${r.value}`).join(' · ')} onPress={edit('measurements')} />
        <ListRow icon="target" field="yolk" title="Goals" subtitle={s.goals[0]!.value} onPress={edit('goals')} />
        <ListRow icon="muscle" field="sky" title="Activity" subtitle={s.activity[0]!.value} onPress={edit('activity')} />
      </ListSection>
      <ListSection title="Food and meals">
        <ListRow
          icon="alert"
          field="peach"
          title="Allergies"
          subtitle={unanswered ? 'Tell us about allergies before generating a meal plan.' : allergies!.value}
          tone={unanswered ? 'warning' : 'default'}
          full
          onPress={edit('allergies')}
        />
        <ListRow icon="leaf" field="leaf" title="Dietary restrictions" subtitle={restrictions!.value} full onPress={edit('restrictions')} />
        <ListRow icon="plate" field="lilac" title="Food preferences" subtitle={s.preferences[0]!.value} onPress={edit('preferences')} />
        <ListRow
          icon="heart"
          field="sky"
          title="Favourites and avoided foods"
          subtitle={`${count(prefs.data?.favourite_food_ids.length)} liked · ${count(prefs.data?.disliked_food_ids.length)} disliked${
            prefs.data?.excluded_ingredients.length ? ` · Avoiding ${prefs.data.excluded_ingredients.join(', ')}` : ''
          }`}
          onPress={edit('foods')}
        />
        <ListRow icon="calendar" field="yolk" title="Meal routine" subtitle={s.routine[0]!.value} full onPress={edit('meal-routine')} />
        <ListRow icon="wallet" field="leaf" title="Budget" subtitle={values(s.budget)} onPress={edit('budget')} />
        <ListRow icon="star" field="lilac" title="Food suggestions" subtitle="Foods picked for you" onPress={() => router.push('/recommendations')} />
        <ListRow icon="pot" field="peach" title="Household" subtitle="Foods for everyone you cook for" onPress={() => router.push('/household')} />
      </ListSection>
    </>
  );
}

export function ProfileScreen() {
  const { fields, spacing } = useTheme();
  const user = useSessionStore((s) => s.user);
  const profile = useProfile();
  const update = useUpdateProfile();
  const signOut = useSessionStore((s) => s.signOut);
  const [deleting, setDeleting] = useState(false);
  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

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
    confirm({ title: 'Sign out of NutriQ?', message: 'Your plans and logs are saved. Reminders on this phone stop until you sign in again.', action: 'Sign out', danger: true, onConfirm: () => signOut() });

  const askToSignOutEverywhere = () =>
    confirm({
      title: 'Sign out everywhere?',
      message: 'This signs you out on every phone and browser, including this one.',
      action: 'Sign out everywhere',
      danger: true,
      onConfirm: () => signOut({ everywhere: true }),
    });

  const askToPause = () =>
    confirm({
      title: 'Pause your account?',
      message: 'You are signed out everywhere and nothing is deleted. Sign in again to come back. A subscription keeps running until you cancel it.',
      action: 'Pause account',
      danger: true,
      onConfirm: pauseMyAccount,
    });

  const chooseTheme = (t: ThemePreference) => {
    setTheme(t);
    update.mutate({ theme: t });
  };

  return (
    <Screen edges={['top']}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: fields.peach }}>
        <View style={{ flex: 1 }}>
          <Text variant="h1" accessibilityRole="header">
            {user?.full_name || user?.first_name}
          </Text>
          <Text>{user?.email}</Text>
        </View>
        <Sticker name="person" size={80} tilt={4} />
      </Card>
      <SubscriptionSummary />
      {profile.isPending ? (
        <CardSkeleton />
      ) : profile.isError && !profile.data ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : profile.data ? (
        <Sections p={profile.data} />
      ) : null}
      <ListSection title="App settings">
        <ListRow icon="bell" field="lilac" title="Reminders and voice" subtitle="Meals, water, quiet hours and read-aloud" onPress={() => router.push('/settings/reminders')} />
        <ListRow icon="moon" field="sky" title="Appearance" subtitle="System follows your phone’s own setting">
          <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
            {(['light', 'dark', 'system'] as const).map((t) => (
              <Chip key={t} label={t === 'system' ? 'System' : t === 'light' ? 'Light' : 'Dark'} selected={theme === t} onPress={() => chooseTheme(t)} />
            ))}
          </View>
        </ListRow>
        <ListRow icon="apple" field="yolk" title="App icon" subtitle="Choose the icon on your home screen" onPress={() => router.push('/settings/app-icon')} />
        <ListRow icon="globe" field="leaf" title="Region and units" subtitle="Country, currency, water units and date format" onPress={() => router.push('/settings/region')} />
        <UpdateRow />
      </ListSection>
      <SecurityCard />
      <ListSection title="Help and data">
        <ListRow icon="chat" field="yolk" title="Help and feedback" subtitle="Report a problem, rate NutriQ or suggest an idea" onPress={() => router.push('/feedback')} />
        <ListRow
          icon="wheat"
          field="leaf"
          title="Download my data"
          subtitle={exportError ?? 'Everything NutriQ stores about you'}
          tone={exportError ? 'warning' : 'default'}
          action={exporting ? 'Preparing…' : undefined}
          disabled={exporting}
          onPress={() => void download()}
        />
        <AnalyticsRow />
      </ListSection>
      <ListSection title="Account">
        <ListRow title="Sign out" onPress={askToSignOut} />
        <ListRow title="Sign out of all devices" onPress={askToSignOutEverywhere} />
        <ListRow title="Pause account" subtitle="Nothing is deleted. Sign in to come back." onPress={askToPause} />
        <ListRow title="Delete account" tone="error" onPress={() => setDeleting(true)} />
      </ListSection>
      <DeleteAccountSheet visible={deleting} onClose={() => setDeleting(false)} />
    </Screen>
  );
}

function UpdateRow() {
  const { ready, busy, message, updatedAt, check, restart } = useAppUpdate();
  const version = `Version ${Constants.expoConfig?.version ?? ''}${updatedAt ? `, updated ${updatedAt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}`;
  return (
    <ListRow
      icon="phone"
      field="peach"
      title="App updates"
      subtitle={message ?? version}
      full
      action={ready ? 'Restart' : busy ? 'Checking…' : 'Check'}
      disabled={busy}
      onPress={() => void (ready ? restart() : check())}
    />
  );
}

/** Opt out of product analytics. Turning it off also deletes the usage events already collected. */
function AnalyticsRow() {
  const consent = useAnalyticsConsent();
  const set = useSetAnalyticsConsent();
  return (
    <ListRow
      icon="chart"
      field="sky"
      title="Share usage data"
      subtitle="Which screens and features you use, never your health or food data. Turning it off deletes what was collected."
      disabled={consent.isPending || set.isPending}
      toggle={{ value: set.isPending ? set.variables : (consent.data?.enabled ?? true), onChange: (v) => set.mutate(v) }}
    />
  );
}
