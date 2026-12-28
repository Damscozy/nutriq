import { fetch as expoFetch } from 'expo/fetch';

import { env } from '@/config/env';
import { ApiError } from '@/core/domain/errors';
import { assistantApi } from '@/services/api/endpoints';
import { tokenManager } from '@/services/api/token-manager';
import { sendMessage } from '../data/datasources/assistantStream';

jest.mock('expo/fetch', () => ({
  fetch: jest.fn(),
}));

describe('assistantStream sendMessage', () => {
  const origApiUrl = env.apiUrl;

  beforeEach(() => {
    jest.clearAllMocks();
    (env as { apiUrl: string | null }).apiUrl = 'https://api.nutriq.test/api/v1';
    jest.spyOn(tokenManager, 'getAccessToken').mockReturnValue('tok');
  });

  afterAll(() => {
    (env as { apiUrl: string | null }).apiUrl = origApiUrl;
  });

  it('streams SSE user_message and done events', async () => {
    const encoder = new TextEncoder();
    const chunks = [
      encoder.encode('event: user_message\ndata: {"id":"u1","content":"Hi"}\n\n'),
      encoder.encode('event: done\ndata: {"id":"a1","content":"Hello!"}\n\n'),
    ];
    let i = 0;
    (expoFetch as jest.Mock).mockResolvedValue({
      ok: true,
      headers: { get: () => 'text/event-stream' },
      body: {
        getReader: () => ({
          read: async () => (i < chunks.length ? { value: chunks[i++], done: false } : { value: undefined, done: true }),
        }),
      },
    });

    const events: string[] = [];
    const res = await sendMessage('conv-1', { client_id: 'c1', content: 'Hi' }, (e) => events.push(e.event));
    expect(events).toEqual(['user_message', 'done']);
    expect(res.userMessage).toEqual({ id: 'u1', content: 'Hi' });
    expect(res.assistantMessage).toEqual({ id: 'a1', content: 'Hello!' });
  });

  it('surfaces non-401/404 API errors directly', async () => {
    (expoFetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 503,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ error: { code: 'AI_NOT_CONFIGURED', message: 'Not configured' } }),
    });

    await expect(sendMessage('conv-1', { client_id: 'c1', content: 'Hi' }, jest.fn())).rejects.toMatchObject({
      code: 'AI_NOT_CONFIGURED',
      status: 503,
    });
  });

  it('returns NETWORK_ERROR if stream drops after receiving an event', async () => {
    const encoder = new TextEncoder();
    let first = true;
    (expoFetch as jest.Mock).mockResolvedValue({
      ok: true,
      headers: { get: () => 'text/event-stream' },
      body: {
        getReader: () => ({
          read: async () => {
            if (first) {
              first = false;
              return { value: encoder.encode('event: user_message\ndata: {"id":"u1"}\n\n'), done: false };
            }
            throw new Error('socket closed');
          },
        }),
      },
    });

    const res = await sendMessage('conv-1', { client_id: 'c1', content: 'Hi' }, jest.fn());
    expect(res.error?.code).toBe('NETWORK_ERROR');
  });

  it('falls back to JSON endpoint and handles AI_UNAVAILABLE', async () => {
    (env as { apiUrl: string | null }).apiUrl = null;
    jest.spyOn(assistantApi, 'send').mockResolvedValueOnce({
      user_message: { id: 'u1' } as never,
      assistant_message: { id: 'a1' } as never,
    });

    const events: string[] = [];
    const res = await sendMessage('conv-1', { client_id: 'c1', content: 'Hi' }, (e) => events.push(e.event));
    expect(events).toEqual(['user_message', 'done']);
    expect(res.assistantMessage).toEqual({ id: 'a1' });

    jest.spyOn(assistantApi, 'send').mockRejectedValueOnce(new ApiError({ code: 'AI_UNAVAILABLE', status: 503, message: 'busy' }));
    const errRes = await sendMessage('conv-1', { client_id: 'c1', content: 'Hi' }, jest.fn());
    expect(errRes.error).toEqual({ code: 'AI_UNAVAILABLE', message: 'busy' });
  });
});
