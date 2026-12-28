import { assistantApi } from '@/services/api/endpoints';

import type { AssistantRepository } from '../../domain/repositories/AssistantRepository';
import { sendMessage } from '../datasources/assistantStream';

export const assistantRepository: AssistantRepository = {
  status: (signal) => assistantApi.status({ signal }),
  suggestions: (signal) => assistantApi.suggestions({ signal }),
  conversations: (signal) => assistantApi.conversations({ signal }),
  createConversation: () => assistantApi.createConversation(),
  deleteConversation: (id) => assistantApi.deleteConversation(id),
  messages: (conversationId, signal) => assistantApi.messages(conversationId, {}, { signal }),
  send: sendMessage,
};
