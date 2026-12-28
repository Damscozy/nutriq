import type { ChatMessage } from '@/types/api';

/** The question being answered: what was asked and what has arrived so far. */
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

export interface SendResult {
  userMessage: ChatMessage | null;
  assistantMessage: ChatMessage | null;
  error: { code: string; message: string } | null;
}
