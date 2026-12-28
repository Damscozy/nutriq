import type { AssistantStatus, AssistantStreamEvent, ChatMessage, Conversation } from '@/types/api';

import type { SendResult } from '../models/chat';

export interface AssistantRepository {
  status(signal?: AbortSignal): Promise<AssistantStatus>;
  suggestions(signal?: AbortSignal): Promise<string[]>;
  conversations(signal?: AbortSignal): Promise<Conversation[]>;
  createConversation(): Promise<Conversation>;
  deleteConversation(id: string): Promise<void>;
  messages(conversationId: string, signal?: AbortSignal): Promise<ChatMessage[]>;
  /** Sends a message and reports the reply as it is written. The same client id never creates a second answer. */
  send(conversationId: string, body: { client_id: string; content: string }, onEvent: (e: AssistantStreamEvent) => void, signal?: AbortSignal): Promise<SendResult>;
}
