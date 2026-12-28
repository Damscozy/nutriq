import { useState } from 'react';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { useAsyncAction } from '@/hooks/useAsyncAction';

import { accountUseCases } from '../../di';
import { canDelete } from '../../domain/usecases/account';

export function useDeleteAccountViewModel() {
  const hasPassword = useSessionStore((s) => s.user?.has_password ?? true);
  const signOut = useSessionStore((s) => s.signOut);
  const [typed, setTyped] = useState('');
  const { error, busy, run } = useAsyncAction();
  return {
    state: { hasPassword, typed, error, busy, canDelete: canDelete(typed, hasPassword) },
    actions: { setTyped, remove: () => void run(() => accountUseCases.delete(typed, hasPassword, () => signOut({ remote: false }))) },
  };
}
