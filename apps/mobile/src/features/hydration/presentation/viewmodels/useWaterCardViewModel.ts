import { router } from 'expo-router';

import { goalShare } from '../../domain/usecases/hydration';
import { useLogWater, usePendingWater } from '../queries';

const QUICK_AMOUNTS = [250, 500];

/** Drinks still waiting to be sent count straight away. */
export function useWaterCardViewModel(date: string, totalMl: number, targetMl: number) {
  const total = totalMl + usePendingWater(date);
  const log = useLogWater();
  return {
    state: { total, share: goalShare(total, targetMl), quickAmounts: QUICK_AMOUNTS },
    actions: { log: (ml: number) => void log(ml), open: () => router.push('/hydration') },
  };
}
