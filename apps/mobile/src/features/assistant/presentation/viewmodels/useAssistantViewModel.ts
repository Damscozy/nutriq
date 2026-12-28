import { router } from 'expo-router';

import { errorMessage } from '@/core/domain/errors';
import { useIsOnline } from '@/stores/network-store';

import { useAssistantStatus, useConversations, useCreateConversation, useSuggestions } from '../queries';

export function useAssistantViewModel() {
  const status = useAssistantStatus();
  const configured = status.data?.configured === true;
  const conversations = useConversations(configured);
  const suggestions = useSuggestions(configured);
  const create = useCreateConversation();
  const online = useIsOnline();
  const open = (id: string, prompt?: string) => router.push({ pathname: '/assistant/[id]', params: { id, ...(prompt ? { prompt } : {}) } });
  return {
    state: {
      loading: status.isPending,
      error: status.isError ? status.error : null,
      configured,
      /** The server has answered, and it has no AI. */
      switchedOff: !!status.data && !configured,
      online,
      creating: create.isPending,
      createError: create.error ? errorMessage(create.error) : null,
      suggestions: suggestions.data ?? [],
      conversations: conversations.data ?? [],
    },
    actions: {
      retry: () => void status.refetch(),
      start: (prompt?: string) => create.mutate(undefined, { onSuccess: (c) => open(c.id, prompt) }),
      open: (id: string) => open(id),
    },
  };
}
