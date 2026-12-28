import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { errorMessage } from '@/core/domain/errors';
import type { FoodCorrectionField } from '@/types/api';

import { canSendCorrection, type CorrectionDraft } from '../../domain/usecases/feedback';
import { useReportFood } from '../queries';

const FIELDS: { field: FoodCorrectionField; label: string }[] = [
  { field: 'nutrition', label: 'Nutrition values' },
  { field: 'serving_size', label: 'Serving size' },
  { field: 'allergens', label: 'Allergens' },
  { field: 'ingredients', label: 'Ingredients' },
  { field: 'name', label: 'Name' },
  { field: 'category', label: 'Category' },
  { field: 'price', label: 'Price' },
  { field: 'image', label: 'Photo' },
  { field: 'other', label: 'Something else' },
];

export function useFoodCorrectionViewModel() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const submit = useReportFood(id);
  const [draft, setDraft] = useState<CorrectionDraft>({ field: null, suggested: '', source: '', message: '' });
  return {
    state: {
      ...draft,
      fields: FIELDS,
      foodName: name ?? 'This food',
      sent: submit.isSuccess,
      canSend: canSendCorrection(draft),
      sending: submit.isPending,
      error: submit.error ? errorMessage(submit.error) : null,
    },
    actions: { set: (patch: Partial<CorrectionDraft>) => setDraft((d) => ({ ...d, ...patch })), send: () => submit.mutate(draft), close: () => router.back() },
  };
}
