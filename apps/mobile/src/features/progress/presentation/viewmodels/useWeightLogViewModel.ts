import { useState } from 'react';

import { confirm } from '@/components/ui/ConfirmSheet';
import { errorMessage } from '@/core/domain/errors';
import { useProfile } from '@/features/profile/presentation/queries';
import type { WeightUnit } from '@/types/api';
import { todayISO } from '@/utils/format';
import { formatWeight } from '@/utils/units';

import { mergeWeighIns, parseWeightKg } from '../../domain/usecases/progress';
import { useDeleteWeight, useLogWeight, usePendingWeights, useWeights } from '../queries';

const RECENT = 5;

export function useWeightLogViewModel(unit: WeightUnit) {
  const weights = useWeights(todayISO());
  const pending = usePendingWeights();
  const logWeight = useLogWeight();
  const del = useDeleteWeight();
  const targetKg = useProfile().data?.target_weight_kg ?? null;
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const kg = parseWeightKg(text, unit);
  const entries = mergeWeighIns(weights.data ?? [], pending);
  const [first, last] = [entries[0], entries.at(-1)];
  return {
    state: {
      text,
      note,
      canLog: kg !== null,
      trend:
        first && last && entries.length > 1
          ? {
              target: targetKg,
              points: entries.map((e) => ({ x: new Date(e.at).getTime(), y: e.kg })),
              label: `Weight trend from ${formatWeight(first.kg, unit)} to ${formatWeight(last.kg, unit)}`,
            }
          : null,
      recent: entries
        .slice(-RECENT)
        .reverse()
        .map((e) => ({ id: e.id, weight: formatWeight(e.kg, unit), date: new Date(e.at).toLocaleDateString(), note: e.note, pending: e.pending })),
      loadError: weights.isError ? weights.error : null,
      deleteError: del.error ? errorMessage(del.error) : null,
    },
    actions: {
      setText,
      setNote,
      log: () => {
        if (kg === null) return;
        logWeight(kg, note);
        setText('');
        setNote('');
      },
      retry: () => void weights.refetch(),
      remove: (id: string) => confirm({ title: 'Remove this weight entry?', action: 'Remove', danger: true, onConfirm: () => del.mutate(id) }),
    },
  };
}
