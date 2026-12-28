import { useState } from 'react';

import { errorMessage } from '@/core/domain/errors';
import type { FeedbackArea, FeedbackItem } from '@/types/api';

import { canSendFeedback, type FeedbackDraft } from '../../domain/usecases/feedback';
import { useMyFeedback, useSendFeedback } from '../queries';

const KINDS: { kind: FeedbackDraft['kind']; label: string }[] = [
  { kind: 'rating', label: 'Rate the app' },
  { kind: 'issue', label: 'Report a problem' },
  { kind: 'feature_request', label: 'Suggest an idea' },
  { kind: 'comment', label: 'Other comment' },
];

const AREAS: { area: FeedbackArea; label: string }[] = [
  { area: 'general', label: 'General' },
  { area: 'meal_plans', label: 'Meal plans' },
  { area: 'foods', label: 'Foods' },
  { area: 'tracking', label: 'Logging meals' },
  { area: 'hydration', label: 'Water' },
  { area: 'progress', label: 'Progress' },
  { area: 'assistant', label: 'Assistant' },
  { area: 'subscriptions', label: 'Subscription' },
  { area: 'notifications', label: 'Reminders' },
  { area: 'account', label: 'Account' },
];

const STATUS_LABEL: Record<FeedbackItem['status'], string> = {
  new: 'Received',
  in_review: 'Being reviewed',
  resolved: 'Resolved',
  dismissed: 'Closed',
};

const HISTORY = 10;

function titleOf(f: FeedbackItem): string {
  if (f.kind === 'rating') return `Rating: ${f.rating} ★`;
  if (f.kind === 'food_correction') return 'Food correction';
  return KINDS.find((k) => k.kind === f.kind)?.label ?? 'Feedback';
}

export function useFeedbackViewModel() {
  const submit = useSendFeedback();
  const mine = useMyFeedback();
  const [draft, setDraft] = useState<FeedbackDraft>({ kind: 'rating', area: 'general', rating: null, message: '' });
  const [sent, setSent] = useState(false);
  return {
    state: {
      ...draft,
      kinds: KINDS,
      areas: AREAS,
      sent,
      canSend: canSendFeedback(draft),
      sending: submit.isPending,
      error: submit.error ? errorMessage(submit.error) : null,
      history: (mine.data ?? []).slice(0, HISTORY).map((f) => ({ id: f.id, title: `${titleOf(f)} · ${STATUS_LABEL[f.status]}`, note: f.resolution_note })),
    },
    actions: {
      set: (patch: Partial<FeedbackDraft>) => setDraft((d) => ({ ...d, ...patch })),
      send: () =>
        submit.mutate(draft, {
          onSuccess: () => {
            setSent(true);
            setDraft((d) => ({ ...d, message: '', rating: null }));
          },
        }),
      sendMore: () => setSent(false),
    },
  };
}
