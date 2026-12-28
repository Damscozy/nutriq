import { getAppIconName, setAlternateAppIcon, supportsAlternateIcons } from 'expo-alternate-app-icons';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';

import { useFlags } from '@/features/experiments';
import { currentSeason, type Season } from '../domain/seasons';

/** The icon on the phone's home screen now; null is the everyday one. */
const useIconStore = create<{ icon: string | null }>(() => ({ icon: supportsAlternateIcons ? getAppIconName() : null }));

export function useSeason(): Season | null {
  return currentSeason(useFlags().data?.flags);
}

export function useAppIcon() {
  return { supported: supportsAlternateIcons, icon: useIconStore((s) => s.icon), setIcon };
}

async function setIcon(icon: string | null): Promise<void> {
  await setAlternateAppIcon(icon);
  useIconStore.setState({ icon });
}

/**
 * Puts the everyday icon back once the server has ended the season. The festive icon is never put on without a tap:
 * iOS shows its own message on every change. Android leaves the app when the icon changes, so there it waits until the
 * person has left anyway.
 */
export function useSeasonEnd(): void {
  const flags = useFlags().data?.flags;
  const { icon } = useAppIcon();
  useEffect(() => {
    if (!flags || !icon || icon === currentSeason(flags)?.icon) return;
    const reset = () => void setIcon(null).catch(() => undefined);
    if (Platform.OS !== 'android') return reset();
    const sub = AppState.addEventListener('change', (state) => state === 'background' && reset());
    return () => sub.remove();
  }, [flags, icon]);
}
