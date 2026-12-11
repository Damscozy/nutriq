import { useMutation } from '@tanstack/react-query';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { authApi } from '@/services/api/endpoints';
import { ApiError } from '@/services/api/errors';
import { useSessionStore } from '@/stores/session-store';
import type { SignInValues, SignUpValues } from './schemas';

export function useSignIn() {
  const signIn = useSessionStore((s) => s.signIn);
  return useMutation({
    mutationFn: (v: SignInValues) => authApi.login({ email: v.email.trim(), password: v.password }),
    onSuccess: (res) => signIn(res),
  });
}

export function useSignUp() {
  const signIn = useSessionStore((s) => s.signIn);
  return useMutation({
    mutationFn: (v: SignUpValues) => authApi.signup({ email: v.email.trim(), password: v.password, first_name: v.first_name.trim() }),
    onSuccess: (res) => signIn(res),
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
    mutationFn: (v: { email: string; code: string; new_password: string }) =>
      authApi.resetPassword({ email: v.email.trim(), code: v.code.trim(), new_password: v.new_password }),
  });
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
