import { useState } from 'react';

import { confirm } from '@/components/ui/ConfirmSheet';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import type { InferredPreference } from '@/types/api';

import { describePreference } from '../../domain/usecases/recommendations';
import { useInferredPreferences, useResetPersonalisation, useSetPreferenceStatus } from '../queries';

export function useInferredPreferencesViewModel() {
  const prefs = useInferredPreferences();
  const setStatus = useSetPreferenceStatus();
  const reset = useResetPersonalisation();
  const { error, run } = useAsyncAction();
  const [cleared, setCleared] = useState(false);
  return {
    state: {
      loading: prefs.isPending,
      loadError: prefs.isError ? prefs.error : null,
      preferences: (prefs.data ?? []).map((p) => ({ ...p, id: `${p.dimension}:${p.key}`, ...describePreference(p) })),
      emptyText: cleared ? 'Everything was cleared.' : 'Nothing learned yet.',
      error,
    },
    actions: {
      retry: () => void prefs.refetch(),
      answer: (p: Pick<InferredPreference, 'dimension' | 'key'>, status: 'confirmed' | 'rejected') =>
        void run(() => setStatus.mutateAsync({ dimension: p.dimension, key: p.key, status })),
      clear: () =>
        confirm({
          title: 'Clear personalisation?',
          message: 'This cannot be undone. Suggestions start again from your profile.',
          action: 'Clear',
          danger: true,
          onConfirm: async () => {
            await reset.mutateAsync();
            setCleared(true);
          },
        }),
    },
  };
}
