/**
 * Streams an assistant reply over SSE (contract: POST /assistant/conversations/{id}/messages with
 * Accept: text/event-stream). Falls back to the JSON endpoint with the same client_id when streaming is not
 * possible (no streaming body, expired token, network hiccup before any event); the server is idempotent.
 */
import { fetch as expoFetch } from 'expo/fetch';

import { env } from '@/config/env';
import { ApiError } from '@/services/api/errors';
import { assistantApi } from '@/services/api/endpoints';
import { tokenManager } from '@/services/api/token-manager';
import type { AssistantStreamEvent, ChatMessage } from '@/types/api';

/** Incremental SSE parser: feed text chunks, get complete events back. */
export class SSEParser {
  private buffer = '';

  push(chunk: string): AssistantStreamEvent[] {
    this.buffer += chunk.replace(/\r\n/g, '\n');
    const out: AssistantStreamEvent[] = [];
    let idx = this.buffer.indexOf('\n\n');
    while (idx !== -1) {
      const block = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 2);
      let event = 'message';
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (data.length > 0) {
        try {
          out.push({ event, data: JSON.parse(data.join('\n')) } as AssistantStreamEvent);
        } catch {
          // ignore malformed events
        }
      }
      idx = this.buffer.indexOf('\n\n');
    }
    return out;
  }
}

export interface SendResult {
  userMessage: ChatMessage | null;
  assistantMessage: ChatMessage | null;
  error: { code: string; message: string } | null;
}

export async function sendMessage(
  conversationId: string,
  body: { client_id: string; content: string },
  onEvent: (e: AssistantStreamEvent) => void,
  signal?: AbortSignal,
): Promise<SendResult> {
  const result: SendResult = { userMessage: null, assistantMessage: null, error: null };
  const handle = (e: AssistantStreamEvent) => {
    if (e.event === 'user_message') result.userMessage = e.data;
    if (e.event === 'done') result.assistantMessage = e.data;
    if (e.event === 'error') result.error = e.data;
    onEvent(e);
  };
  let sawEvent = false;
  const token = tokenManager.getAccessToken();
  if (env.apiUrl && token) {
    try {
      const res = await expoFetch(`${env.apiUrl.replace(/\/$/, '')}/assistant/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal,
      });
      const reader = res.ok && res.headers.get('content-type')?.startsWith('text/event-stream') ? res.body?.getReader() : undefined;
      if (reader) {
        const parser = new SSEParser();
        const decoder = new TextDecoder();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const e of parser.push(decoder.decode(value, { stream: true }))) {
            sawEvent = true;
            handle(e);
          }
        }
        if (result.assistantMessage || result.error) return result;
      } else if (res.status !== 401 && res.status !== 404 && !res.ok) {
        // A definite server answer (validation, 503 not configured, rate limit): surface it.
        const text = await res.text();
        let parsed: { error?: { code?: string; message?: string } } = {};
        try {
          parsed = JSON.parse(text);
        } catch {
          // non-JSON error body
        }
        throw new ApiError({ code: parsed.error?.code ?? 'UNKNOWN', status: res.status, message: parsed.error?.message });
      }
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (signal?.aborted) throw new ApiError({ code: 'ABORTED', status: 0 });
      if (sawEvent) {
        result.error = { code: 'NETWORK_ERROR', message: 'The connection dropped. Tap retry to fetch the reply.' };
        return result;
      }
      // fall through to the JSON request
    }
  }
  // JSON fallback: handles token refresh and replays/regenerates by client_id.
  try {
    const r = await assistantApi.send(conversationId, body);
    handle({ event: 'user_message', data: r.user_message });
    handle({ event: 'done', data: r.assistant_message });
  } catch (e) {
    if (e instanceof ApiError && (e.code === 'AI_UNAVAILABLE' || e.code === 'NETWORK_ERROR' || e.code === 'TIMEOUT')) {
      handle({ event: 'error', data: { code: e.code, message: e.message } });
      return result;
    }
    throw e;
  }
  return result;
}
