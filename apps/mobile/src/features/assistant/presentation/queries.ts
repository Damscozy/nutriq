import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';

import { assistantUseCases } from '../di';

export function useAssistantStatus() {
  return useQuery({ queryKey: queryKeys.assistantStatus, queryFn: ({ signal }) => assistantUseCases.status(signal), staleTime: 5 * 60_000 });
}

export function useConversations(enabled: boolean) {
  return useQuery({ queryKey: queryKeys.conversations, queryFn: ({ signal }) => assistantUseCases.conversations(signal), enabled });
}

export function useSuggestions(enabled: boolean) {
  return useQuery({ queryKey: queryKeys.suggestions, queryFn: ({ signal }) => assistantUseCases.suggestions(signal), enabled, staleTime: 10 * 60_000 });
}

export function useCreateConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => assistantUseCases.createConversation(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.conversations }),
  });
}

export function useDeleteConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => assistantUseCases.deleteConversation(id),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: queryKeys.chatMessages(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.conversations });
    },
  });
}

export function useChatMessages(conversationId: string) {
  return useQuery({ queryKey: queryKeys.chatMessages(conversationId), queryFn: ({ signal }) => assistantUseCases.messages(conversationId, signal) });
}
