import { useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { openPaywall } from '@/features/subscriptions/presentation/openPaywall';
import { queryKeys } from '@/services/query/client';
import { useIsOnline } from '@/stores/network-store';
import type { ChatMessage } from '@/types/api';

import { assistantUseCases } from '../../di';
import type { PendingTurn } from '../../domain/models/chat';
import { applyStreamEvent, canAsk, mergeMessages, newTurn } from '../../domain/usecases/assistant';
import { useChatMessages } from '../queries';

/** The question in flight: streamed text, tool progress and retry. */
function useTurn(conversationId: string) {
  const qc = useQueryClient();
  const [turn, setTurn] = useState<PendingTurn | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const run = useCallback(
    async (clientId: string, content: string) => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      setTurn(newTurn(clientId, content));
      const res = await assistantUseCases.ask(conversationId, clientId, content, (e) => setTurn((t) => t && applyStreamEvent(t, e)), ctrl.signal);
      if (!res.ok) return setTurn((t) => t && { ...t, sending: false, tool: null, error: res.message, errorCode: res.code });
      qc.setQueryData<ChatMessage[]>(queryKeys.chatMessages(conversationId), (prev = []) => mergeMessages(prev, res.messages));
      setTurn(null);
      void qc.invalidateQueries({ queryKey: queryKeys.conversations });
      if (res.planId) void qc.invalidateQueries({ queryKey: ['mealPlans'] });
    },
    [conversationId, qc],
  );

  const send = useCallback((content: string) => void run(Crypto.randomUUID(), content.trim()), [run]);
  const retry = () => {
    if (turn) void run(turn.clientId, turn.content);
  };
  return { turn, send, retry };
}

export function useChatViewModel() {
  const { id, prompt } = useLocalSearchParams<{ id: string; prompt?: string }>();
  const messages = useChatMessages(id);
  const { turn, send, retry } = useTurn(id);
  const online = useIsOnline();
  const [draft, setDraft] = useState('');
  const sentPrompt = useRef(false);

  // A suggestion tapped on the previous screen is asked once, as soon as the empty conversation has loaded.
  useEffect(() => {
    if (prompt && !sentPrompt.current && messages.isSuccess && messages.data.length === 0) {
      sentPrompt.current = true;
      send(prompt);
    }
  }, [prompt, messages.isSuccess, messages.data, send]);

  const canSend = online && !turn?.sending && canAsk(draft);
  return {
    state: {
      messages: messages.data ?? [],
      turn,
      loading: messages.isPending,
      error: messages.isError && !messages.data ? messages.error : null,
      online,
      draft,
      canSend,
      limitReached: turn?.errorCode === 'AI_LIMIT_REACHED',
    },
    actions: {
      reload: () => void messages.refetch(),
      setDraft,
      submit: () => {
        if (!canSend) return;
        setDraft('');
        send(draft);
      },
      retry,
      upgrade: () => openPaywall('ai_limit'),
      openPlan: (planId: string) => router.push(`/plan/${planId}`),
    },
  };
}
