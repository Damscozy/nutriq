import { useState } from 'react';

import { errorMessage } from '@/core/domain/errors';
import { useProfile, useUpdateProfile, useUpdateSection } from '@/features/profile/presentation/queries';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import type { DateFormat, Profile, ProfilePatch, Region, VolumeUnit } from '@/types/api';

import { coverageNote, defaultChanges, effectiveDateFormat, formatDateAs, regionChange, type RegionDefaults } from '../../domain/usecases/regional';
import { useRegions } from '../queries';

const DATE_FORMATS: DateFormat[] = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'YYYY/MM/DD'];
const SAMPLE_DATE = new Date(2026, 11, 31);

const LABELS: Record<keyof RegionDefaults, string> = {
  currency: 'Currency',
  language: 'Language',
  weight_unit: 'Weight',
  height_unit: 'Height',
  volume_unit: 'Water',
};

export function useRegionalSettingsViewModel() {
  const profile = useProfile();
  const regions = useRegions();
  return {
    state: {
      loading: profile.isPending || regions.isPending,
      error: profile.error ?? regions.error,
      ready: profile.data && regions.data ? { profile: profile.data, regions: regions.data.regions } : null,
    },
    actions: { retry: () => void (profile.data ? regions.refetch() : profile.refetch()) },
  };
}

export function useRegionFormViewModel(profile: Profile, regions: Region[]) {
  const personal = useUpdateSection('personal');
  const budget = useUpdateSection('budget');
  const settings = useUpdateProfile();
  const { error, setError, run } = useAsyncAction();
  const [pending, setPending] = useState<Region | null>(null);
  const changes = pending ? defaultChanges(profile, pending) : {};
  const patch = (change: ProfilePatch) => settings.mutate(change, { onError: (e) => setError(errorMessage(e)) });

  const switchTo = (adoptDefaults: boolean) => {
    if (!pending) return;
    const change = regionChange(profile, pending, adoptDefaults);
    void run(async () => {
      await personal.mutateAsync(change.personal);
      if (change.budget) await budget.mutateAsync(change.budget);
      if (change.settings) await settings.mutateAsync(change.settings);
      setPending(null);
    });
  };
  return {
    state: {
      error,
      busy: personal.isPending || budget.isPending || settings.isPending,
      /** The saved country, when it is no longer offered. */
      retiredCountry: regions.some((r) => r.country_code === profile.country_code) ? null : profile.country_code,
      countries: regions.map((r) => ({
        code: r.country_code,
        name: r.name,
        note: coverageNote(r) ?? undefined,
        selected: (pending?.country_code ?? profile.country_code) === r.country_code,
      })),
      pending: pending
        ? {
            name: pending.name,
            changes: (Object.keys(changes) as (keyof RegionDefaults)[]).map((k) => ({ key: k, label: `${LABELS[k]}: ${String(changes[k])}` })),
            budgetNotConverted: !!changes.currency && profile.budget_amount != null,
          }
        : null,
      volumeUnit: profile.volume_unit,
      dateFormat: profile.date_format ?? null,
      dateFormats: DATE_FORMATS,
      dateExample: formatDateAs(SAMPLE_DATE, effectiveDateFormat(profile, regions)),
    },
    actions: {
      choose: (code: string) => setPending(code === profile.country_code ? null : (regions.find((r) => r.country_code === code) ?? null)),
      cancel: () => setPending(null),
      switchTo,
      setVolume: (volume_unit: VolumeUnit) => patch({ volume_unit }),
      setDateFormat: (date_format: DateFormat | null) => patch({ date_format }),
    },
  };
}
