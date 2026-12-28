import { usePreferencesStore } from '@/stores/preferences-store';

import { useAppIcon, useSeason } from './useSeason';

export function useSeasonCardViewModel() {
  const season = useSeason();
  const { supported, icon, failed, choose } = useAppIcon();
  const dismissed = usePreferencesStore((s) => s.seasonDismissed);
  const dismiss = usePreferencesStore((s) => s.dismissSeason);
  const offered = supported && season && icon !== season.icon && dismissed !== season.id ? season : null;
  return {
    state: { season: offered, failed },
    actions: { accept: () => void (offered && choose(offered.icon)), dismiss: () => void (offered && dismiss(offered.id)) },
  };
}
