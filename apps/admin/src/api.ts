/** Talks to the NutriQ API at the same address. The access token stays in memory; only the refresh token is kept, for this tab. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Tokens = { access_token: string; refresh_token: string };

const BASE = '/api/v1';
const KEY = 'nutriq.admin.refresh';
let access: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSignedOut = () => {};

export const hasSession = () => access !== null || sessionStorage.getItem(KEY) !== null;
export const whenSignedOut = (fn: () => void) => {
  onSignedOut = fn;
};

function keep(t: Tokens) {
  access = t.access_token;
  sessionStorage.setItem(KEY, t.refresh_token);
}

function forget() {
  access = null;
  sessionStorage.removeItem(KEY);
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(BASE + path, {
      method,
      cache: 'no-store',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(access ? { Authorization: `Bearer ${access}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'OFFLINE', 'The server could not be reached. Check your connection and try again.');
  }
}

async function failure(res: Response): Promise<ApiError> {
  const e = (await res.json().catch(() => null))?.error;
  return new ApiError(res.status, e?.code ?? 'UNKNOWN', e?.message ?? `The server answered with an error (${res.status}).`, e?.details ?? {});
}

/** Refresh tokens work once, so requests that expire together must share one refresh. */
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const token = sessionStorage.getItem(KEY);
    if (!token) return false;
    access = null;
    const res = await send('POST', '/auth/refresh', { refresh_token: token });
    if (res.ok) {
      keep((await res.json()).data);
      return true;
    }
    // A server that is restarting is not a reason to sign anyone out.
    if (res.status >= 500 || res.status === 429) throw await failure(res);
    return false;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function request(method: string, path: string, body?: unknown): Promise<Response> {
  if (!access && !(await refresh())) {
    forget();
    onSignedOut();
    throw new ApiError(401, 'SIGNED_OUT', 'Please sign in again.');
  }
  let res = await send(method, path, body);
  if (res.status === 401) {
    if (!(await refresh())) {
      forget();
      onSignedOut();
      throw new ApiError(401, 'SIGNED_OUT', 'Please sign in again.');
    }
    res = await send(method, path, body);
  }
  if (!res.ok) throw await failure(res);
  return res;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await request(method, path, body);
  return res.status === 204 ? (undefined as T) : ((await res.json()).data as T);
}

export const api = {
  get: <T>(path: string, query: Record<string, string | number | undefined | null> = {}) => {
    const q = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (v === undefined || v === null || v === '' ? [] : [[k, String(v)]])));
    return call<T>('GET', q.size ? `${path}?${q}` : path);
  },
  post: <T>(path: string, body?: unknown) => call<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => call<T>('PATCH', path, body),
  put: <T>(path: string, body: unknown) => call<T>('PUT', path, body),
  del: <T>(path: string) => call<T>('DELETE', path),
  blob: async (path: string) => (await request('GET', path)).blob(),
};

export async function signIn(email: string, password: string): Promise<void> {
  access = null;
  const res = await send('POST', '/auth/login', { email, password, device: 'Admin dashboard' });
  if (!res.ok) throw await failure(res);
  keep((await res.json()).data.tokens);
}

/** Signs in for the first time: replaces a temporary password with the person's own. */
export async function firstPassword(v: { email: string; temporary_password: string; code: string; new_password: string; confirm_password: string }): Promise<void> {
  access = null;
  const res = await send('POST', '/auth/first-password', v);
  if (!res.ok) throw await failure(res);
  keep((await res.json()).data.tokens);
}

export async function forgotPassword(email: string): Promise<void> {
  const res = await send('POST', '/auth/forgot-password', { email, client: 'admin' });
  if (!res.ok) throw await failure(res);
}

/** The server ends every session of the account, so this tab signs out too. */
export async function resetPassword(v: { token: string; new_password: string; confirm_password: string }): Promise<void> {
  const res = await send('POST', '/auth/reset-password', v);
  if (!res.ok) throw await failure(res);
  forget();
  onSignedOut();
}

export async function signOut(): Promise<void> {
  try {
    // Refreshing replaces the stored token, so it has to happen before the token is read.
    if (access || (await refresh())) await send('POST', '/auth/logout', { refresh_token: sessionStorage.getItem(KEY) });
  } catch {
    // The session also ends here, whatever the server says.
  } finally {
    forget();
    onSignedOut();
  }
}
