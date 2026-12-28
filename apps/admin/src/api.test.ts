import { beforeEach, expect, it, vi } from 'vitest';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const tokens = (n: number) => ({ access_token: `a${n}`, refresh_token: `r${n}` });

let server: (method: string, path: string, auth: string | null, body: Record<string, unknown> | null) => Response;
const calls: string[] = [];

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  calls.length = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = url.replace('/api/v1', '');
    calls.push(`${init.method} ${path}`);
    await Promise.resolve();
    return server(init.method!, path, new Headers(init.headers).get('Authorization'), init.body ? JSON.parse(init.body as string) : null);
  });
});

it('keeps the access token out of storage and sends it with requests', async () => {
  const { api, signIn } = await import('./api');
  server = (_m, path, auth) => (path === '/auth/login' ? json(200, { data: { tokens: tokens(1) } }) : json(200, { data: auth }));
  await signIn('a@b.c', 'x');
  expect(await api.get('/admin/me', { q: '', role: 'admin' })).toBe('Bearer a1');
  expect(calls.at(-1)).toBe('GET /admin/me?role=admin');
  expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('a1');
});

it('refreshes once for requests that expire together', async () => {
  sessionStorage.setItem('nutriq.admin.refresh', 'r1');
  const { api } = await import('./api');
  server = (_m, path, auth, body) => {
    if (path === '/auth/refresh') return body!.refresh_token === 'r1' ? json(200, { data: tokens(2) }) : json(401, {});
    return auth === 'Bearer a2' ? json(200, { data: 'ok' }) : json(401, {});
  };
  expect(await Promise.all([api.get('/one'), api.get('/two'), api.get('/three')])).toEqual(['ok', 'ok', 'ok']);
  expect(calls.filter((c) => c.includes('refresh'))).toHaveLength(1);
  expect(sessionStorage.getItem('nutriq.admin.refresh')).toBe('r2');
});

it('signs out when the session has ended, but not when the server is restarting', async () => {
  sessionStorage.setItem('nutriq.admin.refresh', 'r1');
  const { api, whenSignedOut, hasSession } = await import('./api');
  const out = vi.fn();
  whenSignedOut(out);
  server = () => json(503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'Restarting.' } });
  await expect(api.get('/one')).rejects.toThrow('Restarting.');
  expect([out.mock.calls.length, hasSession()]).toEqual([0, true]);
  server = () => json(401, {});
  await expect(api.get('/one')).rejects.toMatchObject({ code: 'SIGNED_OUT' });
  expect([out.mock.calls.length, hasSession()]).toEqual([1, false]);
});

it('sends a change once and passes on field errors', async () => {
  sessionStorage.setItem('nutriq.admin.refresh', 'r1');
  const { api } = await import('./api');
  server = (_m, path) => (path === '/auth/refresh' ? json(200, { data: tokens(2) }) : json(422, { error: { code: 'VALIDATION_ERROR', message: 'Check it.', details: { reason: 'is required' } } }));
  await expect(api.post('/admin/price-changes', {})).rejects.toMatchObject({ status: 422, details: { reason: 'is required' } });
  expect(calls.filter((c) => c.includes('price-changes'))).toHaveLength(1);
});

it('starts a session only after the temporary password is replaced', async () => {
  const { firstPassword, hasSession, signIn } = await import('./api');
  server = (_m, path) => (path === '/auth/login' ? json(403, { error: { code: 'PASSWORD_CHANGE_REQUIRED', message: 'Temporary.' } }) : json(200, { data: { tokens: tokens(1) } }));
  await expect(signIn('a@b.c', 'x')).rejects.toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
  expect(hasSession()).toBe(false);
  await firstPassword({ email: 'a@b.c', temporary_password: 'x', code: '123456', new_password: 'y', confirm_password: 'y' });
  expect(hasSession()).toBe(true);
});

it('asks for a dashboard link, and signs this tab out after a reset', async () => {
  sessionStorage.setItem('nutriq.admin.refresh', 'r1');
  const { forgotPassword, hasSession, resetPassword } = await import('./api');
  const bodies: unknown[] = [];
  server = (_m, _path, _auth, body) => {
    bodies.push(body);
    return new Response(null, { status: bodies.length === 1 ? 202 : 204 });
  };
  await forgotPassword('a@b.c');
  expect(bodies[0]).toEqual({ email: 'a@b.c', client: 'admin' });
  await resetPassword({ token: 't', new_password: 'y', confirm_password: 'y' });
  expect(hasSession()).toBe(false);
});
