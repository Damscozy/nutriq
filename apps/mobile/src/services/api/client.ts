import type { ApiErrorBody, AuthTokens } from '@/types/api';
import { ApiError } from '@/core/domain/errors';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type QueryValue = string | number | boolean | null | undefined | (string | number)[];

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, QueryValue>;
  /** Send bearer token (default true). Public endpoints pass false. */
  auth?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Number of retries for idempotent requests on network/5xx errors. Defaults to 2 for GET, 0 otherwise. */
  retries?: number;
  headers?: Record<string, string>;
}

export interface ApiResponse<T> {
  data: T;
  status: number;
  headers: Headers;
}

export interface TokenStore {
  getAccessToken(): string | null;
  getRefreshToken(): string | null;
  setTokens(tokens: AuthTokens): Promise<void> | void;
}

export interface ApiClientConfig {
  getBaseUrl: () => string | null;
  tokens: TokenStore;
  /** Called when refresh fails with an auth error — the session store signs the user out. */
  onSessionExpired?: () => void;
  isOnline?: () => boolean;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  defaultTimeoutMs?: number;
  logger?: (line: string) => void;
}

const RETRYABLE_STATUS = new Set([502, 503, 504]);
const NON_RETRYABLE_CODES = new Set(['AI_NOT_CONFIGURED', 'AI_OUTPUT_INVALID']);

export function buildUrl(base: string, path: string, query?: Record<string, QueryValue>): string {
  let url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
  if (query) {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      const value = Array.isArray(v) ? v.join(',') : String(v);
      if (Array.isArray(v) && v.length === 0) continue;
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(value)}`);
    }
    if (parts.length) url += `?${parts.join('&')}`;
  }
  return url;
}

export function backoffDelay(attempt: number, baseMs = 400, maxMs = 8_000): number {
  const exp = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.round(exp / 2 + Math.random() * (exp / 2));
}

async function parseError(res: Response): Promise<ApiError> {
  let body: ApiErrorBody | null = null;
  try {
    body = (await res.json()) as ApiErrorBody;
  } catch {
    body = null;
  }
  const retryAfter = res.headers.get('Retry-After');
  const fallbackCode =
    res.status === 401
      ? 'UNAUTHENTICATED'
      : res.status === 403
        ? 'FORBIDDEN'
        : res.status === 404
          ? 'NOT_FOUND'
          : res.status === 409
            ? 'CONFLICT'
            : res.status === 429
              ? 'RATE_LIMITED'
              : res.status === 400 || res.status === 422
                ? 'VALIDATION_FAILED'
                : 'INTERNAL';
  return new ApiError({
    code: body?.error?.code ?? fallbackCode,
    status: res.status,
    message: body?.error?.message,
    details: body?.error?.details,
    requestId: body?.error?.request_id ?? res.headers.get('X-Request-ID'),
    retryAfterSeconds: retryAfter ? Number(retryAfter) || null : null,
  });
}

export function createApiClient(config: ApiClientConfig) {
  const fetchFn = config.fetchFn ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const sleep = config.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const defaultTimeout = config.defaultTimeoutMs ?? 15_000;
  let refreshPromise: Promise<boolean> | null = null;

  /** Single-flight refresh: concurrent 401s share one /auth/refresh call. Resolves true when new tokens stored. */
  function refreshTokens(): Promise<boolean> {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      const refreshToken = config.tokens.getRefreshToken();
      if (!refreshToken) return false;
      try {
        const res = await send<AuthTokens>('POST', '/auth/refresh', { body: { refresh_token: refreshToken }, auth: false, retries: 0 }, false);
        // Signed out while waiting: storing the new tokens would sign the user back in at the next launch.
        if (config.tokens.getRefreshToken() !== refreshToken) return false;
        await config.tokens.setTokens(res.data);
        return true;
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403 || e.status === 400 || e.status === 422)) {
          return false;
        }
        throw e; // network error — keep the session, surface the error
      }
    })().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  async function once<T>(method: HttpMethod, path: string, opts: RequestOptions): Promise<ApiResponse<T>> {
    const base = config.getBaseUrl();
    if (!base) throw new ApiError({ code: 'NOT_CONFIGURED', status: 0 });
    if (config.isOnline && !config.isOnline()) throw new ApiError({ code: 'OFFLINE', status: 0 });

    const url = buildUrl(base, path, opts.query);
    const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.auth !== false) {
      const token = config.tokens.getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, opts.timeoutMs ?? defaultTimeout);
    const onExternalAbort = () => controller.abort();
    if (opts.signal) {
      if (opts.signal.aborted) controller.abort();
      else opts.signal.addEventListener('abort', onExternalAbort);
    }

    const started = Date.now();
    let res: Response;
    try {
      res = await fetchFn(url, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new ApiError({ code: 'TIMEOUT', status: 0 });
      if (opts.signal?.aborted) throw new ApiError({ code: 'ABORTED', status: 0 });
      throw new ApiError({ code: 'NETWORK_ERROR', status: 0 });
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onExternalAbort);
    }

    // Dev-only logging: method, path (no query values/bodies/tokens), status, duration.
    config.logger?.(`[api] ${method} ${path} → ${res.status} (${Date.now() - started}ms)`);

    if (!res.ok) throw await parseError(res);
    if (res.status === 204) return { data: undefined as T, status: res.status, headers: res.headers };
    const text = await res.text();
    if (!text) return { data: undefined as T, status: res.status, headers: res.headers };
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new ApiError({ code: 'INTERNAL', status: res.status });
    }
    const data = json && typeof json === 'object' && 'data' in json ? (json as { data: T }).data : (json as T);
    return { data, status: res.status, headers: res.headers };
  }

  async function send<T>(method: HttpMethod, path: string, opts: RequestOptions = {}, allowRefresh = true): Promise<ApiResponse<T>> {
    const maxRetries = opts.retries ?? (method === 'GET' ? 2 : 0);
    let attempt = 0;
    let refreshed = false;
    for (;;) {
      try {
        return await once<T>(method, path, opts);
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        const isAuthFailure = e.status === 401 && (e.code === 'TOKEN_EXPIRED' || e.code === 'UNAUTHENTICATED');
        if (isAuthFailure && allowRefresh && opts.auth !== false && !refreshed && config.tokens.getRefreshToken()) {
          refreshed = true;
          const ok = await refreshTokens();
          if (ok) continue; // retry the original request once with the new token
          config.onSessionExpired?.();
          throw e;
        }
        if (isAuthFailure && opts.auth !== false && allowRefresh) {
          config.onSessionExpired?.();
          throw e;
        }
        const retryable =
          (e.code === 'NETWORK_ERROR' || e.code === 'TIMEOUT' || RETRYABLE_STATUS.has(e.status)) &&
          !NON_RETRYABLE_CODES.has(String(e.code));
        if (retryable && attempt < maxRetries && !opts.signal?.aborted) {
          await sleep(backoffDelay(attempt));
          attempt += 1;
          continue;
        }
        throw e;
      }
    }
  }

  return {
    request: send,
    refreshTokens,
    get: <T>(path: string, opts?: RequestOptions) => send<T>('GET', path, opts).then((r) => r.data),
    post: <T>(path: string, body?: unknown, opts?: RequestOptions) => send<T>('POST', path, { ...opts, body }).then((r) => r.data),
    put: <T>(path: string, body?: unknown, opts?: RequestOptions) => send<T>('PUT', path, { ...opts, body }).then((r) => r.data),
    patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => send<T>('PATCH', path, { ...opts, body }).then((r) => r.data),
    delete: <T = void>(path: string, body?: unknown, opts?: RequestOptions) =>
      send<T>('DELETE', path, { ...opts, body }).then((r) => r.data),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
