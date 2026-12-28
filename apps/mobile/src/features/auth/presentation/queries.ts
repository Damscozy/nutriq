import { useMutation, useQuery } from '@tanstack/react-query';

import type { AuthResponse } from '@/types/api';

import { authUseCases } from '../di';
import { DEFAULT_AUTH_CONFIG, type GoogleOutcome } from '../domain/usecases/auth';
import type { ChangePasswordValues, RegisterValues, ResetValues, SignInValues } from '../domain/validators/schemas';
import { useSessionStore } from './state/session-store';
import { offerBiometricSignIn } from './viewmodels/biometricSignIn';

/** Password policy and Google availability from the server. Falls back to the server defaults when offline. */
export function useAuthConfig() {
  const q = useQuery({ queryKey: ['auth', 'config'], queryFn: ({ signal }) => authUseCases.config(signal), staleTime: 60 * 60_000, retry: 1 });
  return q.data ?? DEFAULT_AUTH_CONFIG;
}

function useEnter() {
  const signIn = useSessionStore((s) => s.signIn);
  return async (res: AuthResponse) => {
    await signIn(res);
    void offerBiometricSignIn(res.user);
  };
}

export function useSignIn() {
  const enter = useEnter();
  return useMutation({ mutationFn: (v: SignInValues) => authUseCases.signIn(v), onSuccess: enter });
}

export function useRegister() {
  const signIn = useSessionStore((s) => s.signIn);
  return useMutation({ mutationFn: (v: RegisterValues) => authUseCases.register(v), onSuccess: (res) => signIn(res) });
}

export function useGoogleSignIn() {
  const enter = useEnter();
  return useMutation({
    mutationFn: async (v: { acceptTerms: boolean; idToken?: string }): Promise<GoogleOutcome> => {
      const outcome = await authUseCases.signInWithGoogle(v);
      if (outcome.kind === 'signedIn') await enter(outcome.response);
      return outcome;
    },
  });
}

export function useVerifyEmail() {
  const setUser = useSessionStore((s) => s.setUser);
  return useMutation({ mutationFn: (code: string) => authUseCases.verifyEmail(code), onSuccess: (user) => setUser(user) });
}

export function useResendVerification() {
  return useMutation({ mutationFn: () => authUseCases.resendVerification() });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: (email: string) => authUseCases.forgotPassword(email) });
}

export function useResetPassword() {
  return useMutation({ mutationFn: (v: ResetValues) => authUseCases.resetPassword(v) });
}

export function useChangePassword() {
  return useMutation({ mutationFn: (v: ChangePasswordValues) => authUseCases.changePassword(v) });
}
