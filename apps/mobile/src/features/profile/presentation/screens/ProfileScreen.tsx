import { View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { ListRow, ListSection } from '@/components/ui/List';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { Wrap } from '@/components/ui/Wrap';
import { DeleteAccountSheet } from '@/features/account/presentation/components/DeleteAccountSheet';
import { useAccountViewModel } from '@/features/account/presentation/viewmodels/useAccountViewModel';
import { SecurityCard } from '@/features/auth/presentation/components/SecurityCard';
import { NewsSection } from '@/features/messages/presentation/components/NewsSection';
import { SubscriptionSummary } from '@/features/subscriptions/presentation/components/SubscriptionSummary';
import { Title } from '@/components/ui/motion';
import { useTheme } from '@/theme';

import { ProfileSections } from '../components/ProfileSections';
import { AnalyticsRow, UpdateRow } from '../components/SettingsRows';
import { useProfileViewModel } from '../viewmodels/useProfileViewModel';

export function ProfileScreen() {
  const { fields, spacing } = useTheme();
  const { state, actions } = useProfileViewModel();
  const account = useAccountViewModel();
  const { exporting, exportError } = account.state;

  return (
    <Screen edges={['top']}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: fields.peach }}>
        <View style={{ flex: 1 }}>
          <Title>{state.name ?? ''}</Title>
          <Text>{state.email}</Text>
        </View>
        <Sticker name="person" size={80} tilt={4} />
      </Card>
      <SubscriptionSummary />
      {state.loading ? (
        <CardSkeleton />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={actions.retry} />
      ) : state.profile ? (
        <ProfileSections profile={state.profile} />
      ) : null}
      <ListSection title="App settings">
        <ListRow icon="bell" field="lilac" title="Reminders and voice" subtitle="Meals, water, quiet hours and read-aloud" onPress={actions.openReminders} />
        <ListRow icon="moon" field="sky" title="Appearance" subtitle="System follows your phone’s own setting">
          <Wrap>
            {state.themes.map((t) => (
              <Chip key={t.value} label={t.label} selected={state.theme === t.value} onPress={() => actions.setTheme(t.value)} />
            ))}
          </Wrap>
        </ListRow>
        <ListRow icon="apple" field="yolk" title="App icon" subtitle="Choose the icon on your home screen" onPress={actions.openAppIcon} />
        <ListRow icon="globe" field="leaf" title="Region and units" subtitle="Country, currency, water units and date format" onPress={actions.openRegion} />
        <UpdateRow />
      </ListSection>
      <NewsSection />
      <SecurityCard />
      <ListSection title="Help and data">
        <ListRow icon="chat" field="yolk" title="Help and feedback" subtitle="Report a problem, rate NutriQ or suggest an idea" onPress={actions.openFeedback} />
        <ListRow
          icon="wheat"
          field="leaf"
          title="Download my data"
          subtitle={exportError ?? 'Everything NutriQ stores about you'}
          tone={exportError ? 'warning' : 'default'}
          action={exporting ? 'Preparing…' : undefined}
          disabled={exporting}
          onPress={account.actions.download}
        />
        <AnalyticsRow />
        {actions.openPrivacy ? <ListRow title="Privacy Policy" onPress={actions.openPrivacy} /> : null}
        {actions.openTerms ? <ListRow title="Terms of Service" onPress={actions.openTerms} /> : null}
      </ListSection>
      <ListSection title="Account">
        <ListRow title="Sign out" onPress={account.actions.signOut} />
        <ListRow title="Sign out of all devices" onPress={account.actions.signOutEverywhere} />
        <ListRow title="Pause account" subtitle="Nothing is deleted. Sign in to come back." onPress={account.actions.pause} />
        <ListRow title="Delete account" tone="error" onPress={account.actions.openDelete} />
      </ListSection>
      <DeleteAccountSheet visible={account.state.deleting} onClose={account.actions.closeDelete} />
    </Screen>
  );
}
