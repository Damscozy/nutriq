import { useState } from 'react';

import { useAppFeature } from '@/features/experiments/presentation/queries';
import { useReminderSync } from '@/features/reminders/presentation/viewmodels/useReminderSync';
import { useSeasonEnd } from '@/features/seasons/presentation/viewmodels/useSeason';
import { useAutoPaywall } from '@/features/subscriptions/presentation/viewmodels/useAutoPaywall';
import { useWidgetSync } from '@/features/widget/presentation/viewmodels/useWidgetSync';

/** Signed in and onboarded: keeps reminders, the widget and the app icon in step, and counts taps on the tab bar. */
export function useTabsViewModel() {
  useReminderSync();
  useWidgetSync();
  useAutoPaywall();
  useSeasonEnd();
  const assistant = useAppFeature('assistant');
  // The tab bar keeps an active and an inactive copy of every icon mounted, so only the tap itself can start a movement.
  const [tap, setTap] = useState({ tab: '', count: 0 });
  return {
    state: { taps: (tab: string) => (tap.tab === tab ? tap.count : 0), hidden: (tab: string) => tab === 'assistant' && !assistant },
    actions: { tapped: (tab: string) => setTap(({ count }) => ({ tab, count: count + 1 })) },
  };
}
