import { ApiError, errorMessage } from '@/core/domain/errors';
import type { AssistantStreamEvent, ChatMessage } from '@/types/api';

import type { PendingTurn } from '../models/chat';
import type { AssistantRepository } from '../repositories/AssistantRepository';

export const MAX_MESSAGE_LENGTH = 2000;

const TOOL_LABELS: Record<string, string> = {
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

export const newTurn = (clientId: string, content: string): PendingTurn => ({
  clientId,
  content,
  streamed: '',
  tool: null,
  proposalPlanId: null,
  error: null,
  sending: true,
});

/** What the turn looks like after one more piece of the reply. */
export function applyStreamEvent(turn: PendingTurn, e: AssistantStreamEvent): PendingTurn {
  switch (e.event) {
    case 'delta':
      return { ...turn, streamed: turn.streamed + e.data.text, tool: null };
    case 'tool':
      return { ...turn, tool: e.data.status === 'running' ? (TOOL_LABELS[e.data.name] ?? 'Working…') : null };
    case 'proposal':
      return { ...turn, proposalPlanId: e.data.meal_plan_id };
    default:
      return turn;
  }
}

/** Adds finished messages, replacing any copy already in the list. */
export const mergeMessages = (list: ChatMessage[], add: ChatMessage[]): ChatMessage[] => [...list.filter((m) => !add.some((a) => a.id === m.id)), ...add];

export type AskOutcome = { ok: true; messages: ChatMessage[]; planId: string | null } | { ok: false; message: string; code: string | null };

export const canAsk = (text: string): boolean => text.trim().length > 0 && text.length <= MAX_MESSAGE_LENGTH;

export function createAssistantUseCases(repo: AssistantRepository) {
  return {
    status: (signal?: AbortSignal) => repo.status(signal),
    suggestions: (signal?: AbortSignal) => repo.suggestions(signal),
    conversations: (signal?: AbortSignal) => repo.conversations(signal),
    createConversation: () => repo.createConversation(),
    deleteConversation: (id: string) => repo.deleteConversation(id),
    messages: (conversationId: string, signal?: AbortSignal) => repo.messages(conversationId, signal),

    /** Asks a question. Failures come back as an outcome, so the person can retry with the same client id. */
    async ask(conversationId: string, clientId: string, content: string, onEvent: (e: AssistantStreamEvent) => void, signal?: AbortSignal): Promise<AskOutcome> {
      try {
        const res = await repo.send(conversationId, { client_id: clientId, content }, onEvent, signal);
        if (res.error) return { ok: false, message: res.error.message ?? 'Something went wrong.', code: null };
        return {
          ok: true,
          messages: [res.userMessage, res.assistantMessage].filter((m): m is ChatMessage => !!m),
          planId: res.assistantMessage?.attachments?.meal_plan_id ?? null,
        };
      } catch (e) {
        return { ok: false, message: errorMessage(e), code: e instanceof ApiError ? e.code : null };
      }
    },
  };
}
