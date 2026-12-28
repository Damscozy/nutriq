import { EVERYDAY_ICON, SEASON_ICONS } from '../icons';
import { useAppIcon, useSeason } from './useSeason';

export function useAppIconViewModel() {
  const season = useSeason();
  const { supported, icon, failed, choose } = useAppIcon();
  const options = [
    { name: 'Everyday', icon: null, image: EVERYDAY_ICON },
    ...(season && supported ? [{ name: season.name, icon: season.icon, image: SEASON_ICONS[season.id] }] : []),
  ].map((o) => ({ ...o, selected: o.icon === icon }));
  return { state: { options, festive: !!season, failed }, actions: { choose: (next: string | null) => void choose(next) } };
}
