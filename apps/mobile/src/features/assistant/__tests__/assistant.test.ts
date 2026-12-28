import { ApiError } from '@/core/domain/errors';
import type { ChatMessage } from '@/types/api';

import type { AssistantRepository } from '../domain/repositories/AssistantRepository';
import { applyStreamEvent, createAssistantUseCases, mergeMessages, newTurn } from '../domain/usecases/assistant';

const msg = (id: string) => ({ id, content: id }) as ChatMessage;
const asking = (send: AssistantRepository['send']) => createAssistantUseCases({ send } as AssistantRepository).ask('c', 'k', 'Hi', () => {});

it('builds the reply from streamed pieces and names the tool that is running', () => {
  let t = applyStreamEvent(newTurn('k', 'Hi'), { event: 'tool', data: { name: 'search_food_database', status: 'running' } });
  expect(t.tool).toBe('Searching the food catalogue…');
  t = applyStreamEvent(t, { event: 'delta', data: { text: 'Hel' } });
  t = applyStreamEvent(t, { event: 'delta', data: { text: 'lo' } });
  expect(t).toMatchObject({ streamed: 'Hello', tool: null });
});

it('never lists a message twice', () => {
  expect(mergeMessages([msg('a'), msg('b')], [msg('b'), msg('c')]).map((m) => m.id)).toEqual(['a', 'b', 'c']);
});

it('turns failures into an outcome that keeps the server code', async () => {
  expect(await asking(async () => ({ userMessage: msg('u'), assistantMessage: msg('a'), error: null }))).toMatchObject({ ok: true, planId: null });
  expect(await asking(async () => Promise.reject(new ApiError({ code: 'AI_LIMIT_REACHED', status: 402, message: 'Limit' })))).toMatchObject({ ok: false, code: 'AI_LIMIT_REACHED' });
  expect(await asking(async () => ({ userMessage: null, assistantMessage: null, error: { code: 'X', message: 'Dropped' } }))).toEqual({ ok: false, message: 'Dropped', code: null });
});
