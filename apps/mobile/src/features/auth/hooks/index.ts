import { useMutation, useQuery } from '@tanstack/react-query';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { authApi } from '@/services/api/endpoints';
import { ApiError } from '@/services/api/errors';
import { tokenManager } from '@/services/api/token-manager';
import type { AuthConfig } from '@/types/api';
import { offerBiometricSignIn } from '../services/biometrics';
import { deviceName } from '../services/device';
import { signInWithGoogle } from '../services/google';
import { useSessionStore } from '../stores/session-store';
import { DEFAULT_PASSWORD_POLICY, type ChangePasswordValues, type RegisterValues, type SignInValues } from '../validation/schemas';

/** Password policy and Google availability from the server. Falls back to the server defaults when offline. */
export function useAuthConfig() {
  const q = useQuery({
    queryKey: ['auth', 'config'],
    queryFn: ({ signal }) => authApi.config({ signal }),
    staleTime: 60 * 60_000,
    retry: 1,
  });
  const config: AuthConfig = q.data ?? {
    password_policy: DEFAULT_PASSWORD_POLICY,
    google_enabled: false,
    terms_version: '',
    privacy_version: '',
    email_verification: true,
  };
  return { config, loaded: q.isSuccess };
}

export function useSignIn() {
  const signIn = useSessionStore((s) => s.signIn);
  return useMutation({
    mutationFn: (v: SignInValues) => authApi.login({ email: v.email.trim(), password: v.password, device: deviceName() }),
    onSuccess: async (res) => {
      await signIn(res);
      void offerBiometricSignIn(res.user);
    },
  });
}

export function useRegister() {
  const signIn = useSessionStore((s) => s.signIn);
  return useMutation({
    mutationFn: (v: RegisterValues) =>
      authApi.register({
        full_name: v.full_name.trim(),
        email: v.email.trim(),
        password: v.password,
        confirm_password: v.confirm_password,
        accept_terms: v.accept_terms,
      }),
    onSuccess: (res) => signIn(res),
  });
}

export type GoogleOutcome = { kind: 'signedIn' } | { kind: 'cancelled' } | { kind: 'needsTerms'; idToken: string } | { kind: 'unavailable'; message: string };

/**
 * Runs the native Google flow and exchanges the ID token with the backend. A new account needs Terms acceptance:
 * when the user has not ticked it yet, the outcome is `needsTerms` with the token to resend once they accept.
 */
export function useGoogleSignIn() {
  const signIn = useSessionStore((s) => s.signIn);
  return useMutation({
    mutationFn: async ({ acceptTerms, idToken }: { acceptTerms: boolean; idToken?: string }): Promise<GoogleOutcome> => {
      let token = idToken;
      if (!token) {
        const r = await signInWithGoogle();
        if (r.type === 'cancelled') return { kind: 'cancelled' };
        if (r.type === 'unavailable') return { kind: 'unavailable', message: r.reason };
        token = r.idToken;
      }
      try {
        const res = await authApi.google({ id_token: token, accept_terms: acceptTerms, device: deviceName() });
        await signIn(res);
        void offerBiometricSignIn(res.user);
        return { kind: 'signedIn' };
      } catch (e) {
        if (e instanceof ApiError && e.code === 'VALIDATION_FAILED' && 'accept_terms' in e.details) {
          return { kind: 'needsTerms', idToken: token };
        }
        throw e;
      }
    },
  });
}

export function useVerifyEmail() {
  const setUser = useSessionStore((s) => s.setUser);
  return useMutation({ mutationFn: (code: string) => authApi.verifyEmail(code), onSuccess: (user) => setUser(user) });
}

export function useResendVerification() {
  return useMutation({ mutationFn: () => authApi.resendVerification() });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: (email: string) => authApi.forgotPassword(email.trim()) });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (v: { token: string; new_password: string; confirm_password: string }) =>
      authApi.resetPassword({ token: v.token.trim(), new_password: v.new_password, confirm_password: v.confirm_password }),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: async (v: ChangePasswordValues) => tokenManager.setTokens(await authApi.changePassword(v)),
  });
}

export function useSignOut() {
  const signOut = useSessionStore((s) => s.signOut);
  return useMutation({ mutationFn: (opts?: { everywhere?: boolean }) => signOut(opts) });
}

/**
 * Maps server field errors (422 details) onto form fields. Returns the message to show for errors that are
 * not field-specific, or null when everything was mapped.
 */
export function applyServerErrors<T extends FieldValues>(e: unknown, setError: UseFormSetError<T>, fields: readonly Path<T>[]): string | null {
  if (e instanceof ApiError && Object.keys(e.details).length > 0) {
    let mapped = false;
    for (const [field, reason] of Object.entries(e.details)) {
      if ((fields as readonly string[]).includes(field)) {
        setError(field as Path<T>, { type: 'server', message: capitalise(reason) });
        mapped = true;
      }
    }
    if (mapped) return null;
  }
  return e instanceof ApiError ? e.userMessage : 'Something went wrong. Please try again.';
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
