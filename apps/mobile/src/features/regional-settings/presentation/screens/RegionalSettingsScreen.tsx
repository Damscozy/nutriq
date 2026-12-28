import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { SelectionCard } from '@/components/ui/SelectionCard';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useProfile, useUpdateProfile, useUpdateSection } from '@/features/profile/presentation/queries';
import { errorMessage } from '@/core/domain/errors';
import { useTheme } from '@/theme';
import type { DateFormat, Profile, Region, VolumeUnit } from '@/types/api';

import { useRegions } from '../queries';
import { defaultChanges, effectiveDateFormat, formatDateAs, type RegionDefaults } from '../../domain/usecases/regional';

const DATE_FORMATS: DateFormat[] = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'YYYY/MM/DD'];
const SAMPLE_DATE = new Date(2026, 11, 31);

const LABELS: Record<keyof RegionDefaults, string> = {
  currency: 'Currency',
  language: 'Language',
  weight_unit: 'Weight',
  height_unit: 'Height',
  volume_unit: 'Water',
};

function coverageNote(r: Region): string | null {
  if (r.status === 'beta' && r.food_coverage === 'none') return 'Beta: local foods for this country are not in the catalogue yet.';
  if (r.status === 'beta') return 'Beta: some local foods are still missing.';
  return null;
}

export function RegionalSettingsScreen() {
  const profile = useProfile();
  const regions = useRegions();
  if (profile.isPending || regions.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Region and units' }} />
        <CardSkeleton />
      </Screen>
    );
  }
  if (!profile.data || !regions.data) {
    const err = profile.error ?? regions.error;
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Region and units' }} />
        <ErrorState error={err} onRetry={() => void (profile.data ? regions.refetch() : profile.refetch())} />
      </Screen>
    );
  }
  return <RegionalSettings profile={profile.data} regions={regions.data.regions} />;
}

function RegionalSettings({ profile, regions }: { profile: Profile; regions: Region[] }) {
  const { spacing } = useTheme();
  const personal = useUpdateSection('personal');
  const budget = useUpdateSection('budget');
  const settings = useUpdateProfile();
  const [pending, setPending] = useState<Region | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = personal.isPending || budget.isPending || settings.isPending;
  const current = regions.find((r) => r.country_code === profile.country_code);
  const changes = pending ? defaultChanges(profile, pending) : {};

  const save = async (region: Region, adoptDefaults: boolean) => {
    setError(null);
    try {
      const c = adoptDefaults ? defaultChanges(profile, region) : {};
      await personal.mutateAsync({
        country_code: region.country_code,
        // A Nigerian state code means nothing elsewhere.
        ...(region.country_code !== profile.country_code ? { region: null } : {}),
        ...(c.language ? { language: c.language } : {}),
        ...(c.weight_unit ? { weight_unit: c.weight_unit } : {}),
        ...(c.height_unit ? { height_unit: c.height_unit } : {}),
      });
      if (c.currency) await budget.mutateAsync({ currency: c.currency });
      if (c.volume_unit) await settings.mutateAsync({ volume_unit: c.volume_unit });
      setPending(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const setVolume = (u: VolumeUnit) => settings.mutate({ volume_unit: u }, { onError: (e) => setError(errorMessage(e)) });
  const setDateFormat = (f: DateFormat | null) => settings.mutate({ date_format: f }, { onError: (e) => setError(errorMessage(e)) });
  const dateFormat = effectiveDateFormat(profile, regions);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Region and units' }} />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Country</Text>
        <Text tone="secondary">
          Your country sets local foods, currency and units. Changing it never changes your logged meals or past payments.
        </Text>
        {current ? null : <Text tone="secondary">Your saved country ({profile.country_code}) is no longer offered. You can keep it.</Text>}
        {regions.map((r) => (
          <SelectionCard
            key={r.country_code}
            title={r.name}
            description={coverageNote(r) ?? undefined}
            selected={(pending?.country_code ?? profile.country_code) === r.country_code}
            onPress={() => setPending(r.country_code === profile.country_code ? null : r)}
          />
        ))}
      </Card>

      {pending ? (
        <Card style={{ gap: spacing.sm }} accessibilityLabel="Confirm country change">
          <Text variant="h2">Switch to {pending.name}?</Text>
          {Object.keys(changes).length > 0 ? (
            <>
              <Text tone="secondary">{pending.name} usually uses:</Text>
              {(Object.keys(changes) as (keyof RegionDefaults)[]).map((k) => (
                <Text key={k}>
                  {LABELS[k]}: {String(changes[k])}
                </Text>
              ))}
              {changes.currency && profile.budget_amount != null ? (
                <Text tone="secondary">
                  Your budget amount is not converted. Check it under Budget after switching currency.
                </Text>
              ) : null}
              <Button title="Switch and use these" loading={busy} onPress={() => void save(pending, true)} />
              <Button title="Only change country" variant="secondary" disabled={busy} onPress={() => void save(pending, false)} />
            </>
          ) : (
            <Button title={`Switch to ${pending.name}`} loading={busy} onPress={() => void save(pending, false)} />
          )}
          <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setPending(null)} />
        </Card>
      ) : null}

      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Water</Text>
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          <Chip label="Millilitres (ml)" selected={profile.volume_unit === 'ml'} onPress={() => setVolume('ml')} />
          <Chip label="Fluid ounces (fl oz)" selected={profile.volume_unit === 'fl_oz'} onPress={() => setVolume('fl_oz')} />
        </View>
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Date format</Text>
        <Text tone="secondary">Example: {formatDateAs(SAMPLE_DATE, dateFormat)}</Text>
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          <Chip label="Country default" selected={profile.date_format == null} onPress={() => setDateFormat(null)} />
          {DATE_FORMATS.map((f) => (
            <Chip key={f} label={f} selected={profile.date_format === f} onPress={() => setDateFormat(f)} />
          ))}
        </View>
      </Card>
      <FormError message={error} />
    </Screen>
  );
}
