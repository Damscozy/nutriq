import { createApiClient, buildUrl } from '../client';
import { ApiError } from '@/core/domain/errors';
import type { AuthTokens } from '@/types/api';

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function setup(responses: ((url: string, init: RequestInit) => Response | Promise<Response>)[], opts: { online?: boolean } = {}) {
  let tokens: AuthTokens | null = { access_token: 'old', refresh_token: 'r1', access_expires_at: '', refresh_expires_at: '' };
  const calls: { url: string; init: RequestInit }[] = [];
  const expired = jest.fn();
  const fetchFn = jest.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error('unexpected request ' + url);
    return next(url, init);
  });
  const client = createApiClient({
    getBaseUrl: () => 'https://api.test/api/v1',
    tokens: {
      getAccessToken: () => tokens?.access_token ?? null,
      getRefreshToken: () => tokens?.refresh_token ?? null,
      setTokens: (t) => void (tokens = t),
    },
    onSessionExpired: expired,
    isOnline: () => opts.online ?? true,
    fetchFn: fetchFn as unknown as typeof fetch,
    sleep: async () => undefined,
  });
  return { client, calls, expired, getTokens: () => tokens };
}

describe('api client', () => {
  it('unwraps the data envelope and sends the bearer token', async () => {
    const { client, calls } = setup([() => json(200, { data: { id: 'u1' } })]);
    await expect(client.get('/me')).resolves.toEqual({ id: 'u1' });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer old');
  });

  it('refreshes once on TOKEN_EXPIRED and retries the original request', async () => {
    const { client, calls, getTokens } = setup([
      () => json(401, { error: { code: 'TOKEN_EXPIRED', message: 'x' } }),
      () => json(200, { data: { access_token: 'new', refresh_token: 'r2', access_expires_at: '', refresh_expires_at: '' } }),
      () => json(200, { data: { ok: true } }),
    ]);
    await expect(client.get('/me')).resolves.toEqual({ ok: true });
    expect(calls[1]!.url).toContain('/auth/refresh');
    expect((calls[2]!.init.headers as Record<string, string>).Authorization).toBe('Bearer new');
    expect(getTokens()?.refresh_token).toBe('r2');
  });

  it('shares one refresh between concurrent 401s (single flight)', async () => {
    let refreshCount = 0;
    const handler = (url: string, init: RequestInit) => {
      if (url.includes('/auth/refresh')) {
        refreshCount += 1;
        return json(200, { data: { access_token: 'new', refresh_token: 'r2', access_expires_at: '', refresh_expires_at: '' } });
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === 'Bearer new' ? json(200, { data: 1 }) : json(401, { error: { code: 'TOKEN_EXPIRED', message: 'x' } });
    };
    const { client } = setup(Array.from({ length: 6 }, () => handler));
    await Promise.all([client.get('/a'), client.get('/b')]);
    expect(refreshCount).toBe(1);
  });

  it('signs out when refresh is rejected', async () => {
    const { client, expired } = setup([
      () => json(401, { error: { code: 'TOKEN_EXPIRED', message: 'x' } }),
      () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } }),
    ]);
    await expect(client.get('/me')).rejects.toBeInstanceOf(ApiError);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('retries idempotent GETs on 503 but not POSTs', async () => {
    const ok = setup([() => json(503, {}), () => json(200, { data: 'fine' })]);
    await expect(ok.client.get('/x')).resolves.toBe('fine');
    const post = setup([() => json(503, {})]);
    await expect(post.client.post('/x', {})).rejects.toMatchObject({ status: 503 });
  });

  it('normalises server errors into safe messages and field details', async () => {
    const { client } = setup([() => json(422, { error: { code: 'VALIDATION_FAILED', message: 'raw', details: { email: 'is invalid' }, request_id: 'rid' } })]);
    const err = (await client.post('/auth/signup', {}).catch((e) => e)) as ApiError;
    expect(err.code).toBe('VALIDATION_FAILED');
    expect(err.details.email).toBe('is invalid');
    expect(err.userMessage).not.toContain('raw');
    expect(err.requestId).toBe('rid');
  });

  it('fails fast when offline and on timeouts', async () => {
    const offline = setup([], { online: false });
    await expect(offline.client.get('/x')).rejects.toMatchObject({ code: 'OFFLINE' });
    const network = setup([
      () => Promise.reject(new TypeError('Network request failed')),
      () => Promise.reject(new TypeError('Network request failed')),
      () => Promise.reject(new TypeError('Network request failed')),
    ]);
    await expect(network.client.get('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('builds query strings, skipping empty values', () => {
    expect(buildUrl('https://a/v1', '/foods', { q: 'jollof rice', ids: ['1', '2'], empty: '', none: undefined, list: [] })).toBe(
      'https://a/v1/foods?q=jollof%20rice&ids=1%2C2',
    );
  });
});
