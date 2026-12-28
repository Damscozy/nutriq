import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';

import { useFlags } from '@/features/experiments/presentation/queries';

import { appIconUseCases } from '../../di';
import { currentSeason, type Season } from '../../domain/seasons';
import { seasonOver } from '../../domain/usecases/appIcon';

const useIconStore = create<{ icon: string | null }>(() => ({ icon: appIconUseCases.current() }));

export function useSeason(): Season | null {
  return currentSeason(useFlags().data?.flags);
}

async function setIcon(icon: string | null): Promise<void> {
  await appIconUseCases.change(icon);
  useIconStore.setState({ icon });
}

export function useAppIcon() {
  const icon = useIconStore((s) => s.icon);
  const [failed, setFailed] = useState(false);
  const choose = async (next: string | null) => {
    setFailed(false);
    if (next !== icon) await setIcon(next).catch(() => setFailed(true));
  };
  return { supported: appIconUseCases.supported, icon, failed, choose };
}

/**
 * Puts the everyday icon back once the server has ended the season. The festive icon is never put on without a tap:
 * iOS shows its own message on every change. Android leaves the app when the icon changes, so there it waits until the
 * person has left anyway.
 */
export function useSeasonEnd(): void {
  const flags = useFlags().data?.flags;
  const icon = useIconStore((s) => s.icon);
  useEffect(() => {
    if (!seasonOver(flags, icon)) return;
    const reset = () => void setIcon(null).catch(() => undefined);
    if (Platform.OS !== 'android') return reset();
    const sub = AppState.addEventListener('change', (state) => state === 'background' && reset());
    return () => sub.remove();
  }, [flags, icon]);
}
