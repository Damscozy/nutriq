import { Stack } from 'expo-router';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, Chip, ErrorState, Screen, SectionCard, SelectionCard, Text, Wrap } from '@/components/ui';
import { useTheme } from '@/theme';
import type { Profile, Region } from '@/types/api';

import { useRegionalSettingsViewModel, useRegionFormViewModel } from '../viewmodels/useRegionalSettingsViewModel';

export function RegionalSettingsScreen() {
  const { state, actions } = useRegionalSettingsViewModel();
  if (state.ready) return <RegionForm {...state.ready} />;
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Region and units' }} />
      {state.loading ? <CardSkeleton /> : <ErrorState error={state.error} onRetry={actions.retry} />}
    </Screen>
  );
}

function RegionForm({ profile, regions }: { profile: Profile; regions: Region[] }) {
  const { spacing } = useTheme();
  const { state, actions } = useRegionFormViewModel(profile, regions);
  const { pending, busy } = state;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Region and units' }} />
      <SectionCard title="Country">
        <Text tone="secondary">
          Your country sets local foods, currency and units. Changing it never changes your logged meals or past payments.
        </Text>
        {state.retiredCountry ? <Text tone="secondary">Your saved country ({state.retiredCountry}) is no longer offered. You can keep it.</Text> : null}
        {state.countries.map((c) => (
          <SelectionCard key={c.code} title={c.name} description={c.note} selected={c.selected} onPress={() => actions.choose(c.code)} />
        ))}
      </SectionCard>

      {pending ? (
        <Card style={{ gap: spacing.sm }} accessibilityLabel="Confirm country change">
          <Text variant="h2">Switch to {pending.name}?</Text>
          {pending.changes.length > 0 ? (
            <>
              <Text tone="secondary">{pending.name} usually uses:</Text>
              {pending.changes.map((c) => (
                <Text key={c.key}>{c.label}</Text>
              ))}
              {pending.budgetNotConverted ? (
                <Text tone="secondary">
                  Your budget amount is not converted. Check it under Budget after switching currency.
                </Text>
              ) : null}
              <Button title="Switch and use these" loading={busy} onPress={() => actions.switchTo(true)} />
              <Button title="Only change country" variant="secondary" disabled={busy} onPress={() => actions.switchTo(false)} />
            </>
          ) : (
            <Button title={`Switch to ${pending.name}`} loading={busy} onPress={() => actions.switchTo(false)} />
          )}
          <Button title="Cancel" variant="ghost" disabled={busy} onPress={actions.cancel} />
        </Card>
      ) : null}

      <SectionCard title="Water">
        <Wrap>
          <Chip label="Millilitres (ml)" selected={state.volumeUnit === 'ml'} onPress={() => actions.setVolume('ml')} />
          <Chip label="Fluid ounces (fl oz)" selected={state.volumeUnit === 'fl_oz'} onPress={() => actions.setVolume('fl_oz')} />
        </Wrap>
      </SectionCard>

      <SectionCard title="Date format">
        <Text tone="secondary">Example: {state.dateExample}</Text>
        <Wrap>
          <Chip label="Country default" selected={state.dateFormat === null} onPress={() => actions.setDateFormat(null)} />
          {state.dateFormats.map((f) => (
            <Chip key={f} label={f} selected={state.dateFormat === f} onPress={() => actions.setDateFormat(f)} />
          ))}
        </Wrap>
      </SectionCard>
      <FormError message={state.error} />
    </Screen>
  );
}
