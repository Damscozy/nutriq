import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError, errorMessage } from '@/core/domain/errors';
import { assistantApi } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';
import type { ChatMessage } from '@/types/api';
import { sendMessage } from '../data/datasources/assistantStream';

export function useConversations(enabled: boolean) {
  return useQuery({ queryKey: queryKeys.conversations, queryFn: ({ signal }) => assistantApi.conversations({ signal }), enabled });
}

export function useSuggestions(enabled: boolean) {
  return useQuery({ queryKey: queryKeys.suggestions, queryFn: ({ signal }) => assistantApi.suggestions({ signal }), enabled, staleTime: 10 * 60_000 });
}

export function useCreateConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => assistantApi.createConversation(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.conversations }),
  });
}

export function useDeleteConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => assistantApi.deleteConversation(id),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: queryKeys.chatMessages(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.conversations });
    },
  });
}

export const TOOL_LABELS: Record<string, string> = {
  get_user_profile: 'Checking your profile…',
  get_dietary_preferences: 'Checking your preferences…',
  search_food_database: 'Searching the food catalogue…',
  get_food_nutrition: 'Looking up nutrition…',
  calculate_nutrition: 'Calculating nutrition…',
  validate_meal_plan: 'Checking the plan…',
  exclude_food: 'Updating your exclusions…',
  generate_meal_plan: 'Building a draft plan…',
  replace_meal: 'Replacing a meal…',
  update_meal_schedule: 'Updating your schedule…',
};

export interface PendingTurn {
  clientId: string;
  content: string;
  streamed: string;
  tool: string | null;
  proposalPlanId: string | null;
  error: string | null;
  /** Server error code, so the screen can offer an upgrade for AI_LIMIT_REACHED instead of a retry. */
  errorCode?: string | null;
  sending: boolean;
}

/** Messages for a conversation plus the in-flight turn (streamed text, tool progress, retry). */
export function useChat(conversationId: string) {
  const qc = useQueryClient();
  const messages = useQuery({
    queryKey: queryKeys.chatMessages(conversationId),
    queryFn: ({ signal }) => assistantApi.messages(conversationId, {}, { signal }),
  });
  const [turn, setTurn] = useState<PendingTurn | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const run = useCallback(
    async (clientId: string, content: string) => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      setTurn({ clientId, content, streamed: '', tool: null, proposalPlanId: null, error: null, sending: true });
      try {
        const res = await sendMessage(
          conversationId,
          { client_id: clientId, content },
          (e) => {
            setTurn((t) => {
              if (!t) return t;
              switch (e.event) {
                case 'delta':
                  return { ...t, streamed: t.streamed + e.data.text, tool: null };
                case 'tool':
                  return { ...t, tool: e.data.status === 'running' ? (TOOL_LABELS[e.data.name] ?? 'Working…') : null };
                case 'proposal':
                  return { ...t, proposalPlanId: e.data.meal_plan_id };
                default:
                  return t;
              }
            });
          },
          ctrl.signal,
        );
        if (res.error) {
          setTurn((t) => (t ? { ...t, sending: false, tool: null, error: res.error?.message ?? 'Something went wrong.' } : t));
          return;
        }
        const add = [res.userMessage, res.assistantMessage].filter((m): m is ChatMessage => !!m);
        qc.setQueryData<ChatMessage[]>(queryKeys.chatMessages(conversationId), (prev = []) => [
          ...prev.filter((m) => !add.some((a) => a.id === m.id)),
          ...add,
        ]);
        setTurn(null);
        void qc.invalidateQueries({ queryKey: queryKeys.conversations });
        if (res.assistantMessage?.attachments?.meal_plan_id) void qc.invalidateQueries({ queryKey: ['mealPlans'] });
      } catch (e) {
        const code = e instanceof ApiError ? e.code : null;
        setTurn((t) => (t ? { ...t, sending: false, tool: null, error: errorMessage(e), errorCode: code } : t));
      }
    },
    [conversationId, qc],
  );

  const send = useCallback((content: string) => run(Crypto.randomUUID(), content.trim()), [run]);
  const retry = useCallback(() => {
    if (turn) void run(turn.clientId, turn.content);
  }, [run, turn]);

  return { messages, turn, send, retry };
}
