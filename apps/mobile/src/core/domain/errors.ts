import type { ApiErrorCode } from '@/types/api';

/** Client-side error codes in addition to the contract's server codes. */
export type ClientErrorCode = 'NETWORK_ERROR' | 'TIMEOUT' | 'OFFLINE' | 'ABORTED' | 'NOT_CONFIGURED' | 'UNKNOWN';
export type AnyErrorCode = ApiErrorCode | ClientErrorCode;

const USER_MESSAGES: Record<AnyErrorCode, string> = {
  VALIDATION_FAILED: 'Some details need another look. Please check the highlighted fields.',
  UNAUTHENTICATED: 'Your session has ended. Please sign in again.',
  TOKEN_EXPIRED: 'Your session has ended. Please sign in again.',
  INVALID_CREDENTIALS: 'That email and password combination didn’t work. Please try again.',
  EMAIL_NOT_VERIFIED: 'Please verify your email address to continue.',
  FORBIDDEN: 'You don’t have access to this.',
  NOT_FOUND: 'We couldn’t find what you were looking for. It may have been removed.',
  CONFLICT: 'This was changed elsewhere. Please refresh and try again.',
  ACCOUNT_DISABLED: 'This account is not active. Contact support if you think this is a mistake.',
  PASSWORD_CHANGE_REQUIRED: 'This password is temporary. Use Forgot password to choose your own, or sign in to the admin dashboard first.',
  TEMP_PASSWORD_EXPIRED: 'This temporary password has expired. Use Forgot password to choose your own.',
  SERVICE_UNAVAILABLE: 'This service is temporarily unavailable. Please try again shortly.',
  NOT_IMPLEMENTED: 'This feature is not available yet.',
  EMAIL_TAKEN: 'An account with this email already exists. Try signing in instead.',
  PLAN_NOT_READY: 'Every meal needs to be accepted and the plan must pass validation before it can be activated.',
  PLAN_NEEDS_REVALIDATION: 'Your dietary restrictions changed, so this plan needs to be revalidated first.',
  RATE_LIMITED: 'You’re going a little fast. Please wait a moment and try again.',
  AI_NOT_CONFIGURED: 'The AI assistant is not configured on this server.',
  AI_UNAVAILABLE: 'The AI assistant is temporarily unavailable. Please try again shortly.',
  AI_OUTPUT_INVALID: 'The AI couldn’t produce a valid result this time. Please try again.',
  PREMIUM_REQUIRED: 'This feature is part of a NutriQ subscription.',
  AI_LIMIT_REACHED: 'You’ve used today’s AI messages. Try again later or upgrade for more.',
  INTERNAL: 'Something went wrong on our side. Please try again.',
  NETWORK_ERROR: 'We couldn’t reach NutriQ. Check your connection and try again.',
  TIMEOUT: 'This is taking longer than expected. Please try again.',
  OFFLINE: 'You’re offline. This action needs an internet connection.',
  ABORTED: 'The request was cancelled.',
  NOT_CONFIGURED: 'The app is not connected to a server. Set EXPO_PUBLIC_API_URL and restart.',
  UNKNOWN: 'Something went wrong. Please try again.',
};

export function userMessageFor(code: string): string {
  return (USER_MESSAGES as Record<string, string>)[code] ?? USER_MESSAGES.UNKNOWN;
}

export class ApiError extends Error {
  readonly code: AnyErrorCode | string;
  readonly status: number;
  readonly details: Record<string, string>;
  readonly requestId: string | null;
  readonly retryAfterSeconds: number | null;
  /** Safe text to show users. Never the raw server/JS error. */
  readonly userMessage: string;

  constructor(opts: {
    code: AnyErrorCode | string;
    status: number;
    message?: string;
    details?: Record<string, string>;
    requestId?: string | null;
    retryAfterSeconds?: number | null;
  }) {
    super(opts.message ?? userMessageFor(opts.code));
    this.name = 'ApiError';
    this.code = opts.code;
    this.status = opts.status;
    this.details = opts.details ?? {};
    this.requestId = opts.requestId ?? null;
    this.retryAfterSeconds = opts.retryAfterSeconds ?? null;
    this.userMessage = userMessageFor(opts.code);
  }

  get isNetwork(): boolean {
    return this.code === 'NETWORK_ERROR' || this.code === 'TIMEOUT' || this.code === 'OFFLINE';
  }

  get isServerError(): boolean {
    return this.status >= 500;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

/** Normalise anything thrown into an ApiError (for UI display). */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e && typeof e === 'object' && 'name' in e && (e as { name: string }).name === 'AbortError') {
    return new ApiError({ code: 'ABORTED', status: 0 });
  }
  return new ApiError({ code: 'UNKNOWN', status: 0 });
}

/** User-friendly message for any error. */
export function errorMessage(e: unknown): string {
  return toApiError(e).userMessage;
}
