import { ApiError } from '@/core/domain/errors';
import type { AuthConfig, AuthResponse } from '@/types/api';

import type { AuthRepository, GoogleSignIn } from '../repositories/AuthRepository';
import { DEFAULT_PASSWORD_POLICY, extractResetToken, type ChangePasswordValues, type RegisterValues, type ResetValues, type SignInValues } from '../validators/schemas';

/** Used until the server's own settings have arrived. */
export const DEFAULT_AUTH_CONFIG: AuthConfig = {
  password_policy: DEFAULT_PASSWORD_POLICY,
  google_enabled: false,
  terms_version: '',
  privacy_version: '',
  email_verification: true,
};

/** `needsTerms`: a new account, which needs the Terms accepted. Send the token again once they are. */
export type GoogleOutcome =
  | { kind: 'signedIn'; response: AuthResponse }
  | { kind: 'cancelled' }
  | { kind: 'needsTerms'; idToken: string }
  | { kind: 'unavailable'; message: string };

export function googleErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'NOT_CONFIGURED') return 'Google sign-in is not set up on the server yet.';
    if (e.code === 'INVALID_CREDENTIALS') return 'Google sign-in could not be verified. Please try again.';
    return e.message && e.status === 422 ? e.message : e.userMessage;
  }
  return 'Google sign-in failed. Please try again.';
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Splits a server error into messages for the form's own fields and one for the whole form. */
export function fieldErrors(e: unknown, fields: readonly string[]): { fields: [string, string][]; form: string | null } {
  if (e instanceof ApiError) {
    const known = Object.entries(e.details).filter(([field]) => fields.includes(field));
    if (known.length > 0) return { fields: known.map(([field, reason]) => [field, capitalise(reason)]), form: null };
  }
  return { fields: [], form: e instanceof ApiError ? e.userMessage : 'Something went wrong. Please try again.' };
}

/** The name and email are on the first step of sign-up, so an error about them goes back there. */
export const belongsToFirstStep = (e: unknown): boolean =>
  e instanceof ApiError && (e.code === 'EMAIL_TAKEN' || 'email' in e.details || 'full_name' in e.details);

export function createAuthUseCases(repo: AuthRepository, google: GoogleSignIn) {
  return {
    config: (signal?: AbortSignal) => repo.config(signal),
    signIn: (v: SignInValues) => repo.login({ ...v, email: v.email.trim() }),
    register: (v: RegisterValues) => repo.register({ ...v, full_name: v.full_name.trim(), email: v.email.trim() }),

    googleUnavailableReason: () => google.unavailableReason(),
    /** Opens Google's sign-in unless there is a token already, then exchanges the token with our server. */
    async signInWithGoogle({ acceptTerms, idToken }: { acceptTerms: boolean; idToken?: string }): Promise<GoogleOutcome> {
      let token = idToken;
      if (!token) {
        const r = await google.signIn();
        if (r.type === 'cancelled') return { kind: 'cancelled' };
        if (r.type === 'unavailable') return { kind: 'unavailable', message: r.reason };
        token = r.idToken;
      }
      try {
        return { kind: 'signedIn', response: await repo.google(token, acceptTerms) };
      } catch (e) {
        if (e instanceof ApiError && e.code === 'VALIDATION_FAILED' && 'accept_terms' in e.details) return { kind: 'needsTerms', idToken: token };
        throw e;
      }
    },

    verifyEmail: (code: string) => repo.verifyEmail(code),
    resendVerification: () => repo.resendVerification(),
    forgotPassword: (email: string) => repo.forgotPassword(email.trim()),
    /** Accepts the code itself or the whole link from the email. */
    resetPassword: (v: ResetValues) => repo.resetPassword({ ...v, token: extractResetToken(v.token).trim() }),
    changePassword: (v: ChangePasswordValues) => repo.changePassword(v),
  };
}
