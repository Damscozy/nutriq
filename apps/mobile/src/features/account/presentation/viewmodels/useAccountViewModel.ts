import { useState } from 'react';

import { confirm } from '@/components/ui/ConfirmSheet';
import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { useAsyncAction } from '@/hooks/useAsyncAction';

import { accountUseCases } from '../../di';

/** Download my data, sign out, pause and delete. */
export function useAccountViewModel() {
  const signOut = useSessionStore((s) => s.signOut);
  const exporting = useAsyncAction();
  const [deleting, setDeleting] = useState(false);
  return {
    state: { exporting: exporting.busy, exportError: exporting.error, deleting },
    actions: {
      download: () =>
        void exporting.run(async () => {
          if ((await accountUseCases.exportData()) === 'unavailable') exporting.setError('Sharing files isn’t available on this device.');
        }),
      signOut: () =>
        confirm({
          title: 'Sign out of NutriQ?',
          message: 'Your plans and logs are saved. Reminders on this phone stop until you sign in again.',
          action: 'Sign out',
          danger: true,
          onConfirm: () => signOut(),
        }),
      signOutEverywhere: () =>
        confirm({
          title: 'Sign out everywhere?',
          message: 'This signs you out on every phone and browser, including this one.',
          action: 'Sign out everywhere',
          danger: true,
          onConfirm: () => signOut({ everywhere: true }),
        }),
      pause: () =>
        confirm({
          title: 'Pause your account?',
          message: 'You are signed out everywhere and nothing is deleted. Sign in again to come back. A subscription keeps running until you cancel it.',
          action: 'Pause account',
          danger: true,
          onConfirm: () => accountUseCases.pause(() => signOut({ remote: false })),
        }),
      openDelete: () => setDeleting(true),
      closeDelete: () => setDeleting(false),
    },
  };
}
