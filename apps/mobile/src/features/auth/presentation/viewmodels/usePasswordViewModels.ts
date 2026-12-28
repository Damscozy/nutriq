import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useWatch } from 'react-hook-form';

import { errorMessage } from '@/core/domain/errors';

import { forgotSchema, makeChangePasswordSchema, makeResetSchema, type ChangePasswordValues, type ForgotValues, type ResetValues } from '../../domain/validators/schemas';
import { useAuthConfig, useChangePassword, useForgotPassword, useResetPassword } from '../queries';
import { goBack } from './goBack';
import { useServerForm } from './useServerForm';

export function useForgotPasswordViewModel() {
  const forgot = useForgotPassword();
  const { control, handleSubmit, formError, setFormError } = useServerForm<ForgotValues>(forgotSchema, { email: '' }, ['email']);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const submit = handleSubmit((v) => {
    if (forgot.isPending) return;
    setFormError(null);
    forgot.mutate(v.email, { onSuccess: () => setSentTo(v.email.trim()), onError: (e) => setFormError(errorMessage(e)) });
  });
  return {
    state: { control, formError, sentTo, submitting: forgot.isPending },
    actions: { submit: () => void submit(), back: () => goBack('/sign-in'), enterLink: () => router.push('/reset-password') },
  };
}

/** Opened from the emailed link (nutriq://reset-password?token=…) or by pasting the link. */
export function useResetPasswordViewModel() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const fromLink = typeof token === 'string' && token.length > 0;
  const policy = useAuthConfig().password_policy;
  const schema = useMemo(() => makeResetSchema(policy), [policy]);
  const reset = useResetPassword();
  const { control, handleSubmit, formError, setFormError, showError } = useServerForm<ResetValues>(
    schema,
    { token: fromLink ? token : '', new_password: '', confirm_password: '' },
    ['token', 'new_password', 'confirm_password'],
  );
  const password = useWatch({ control, name: 'new_password' });
  const submit = handleSubmit((v) => {
    if (reset.isPending) return;
    setFormError(null);
    reset.mutate(v, { onError: showError });
  });
  return {
    state: { control, fromLink, policy, password, formError, submitting: reset.isPending, done: reset.isSuccess },
    actions: { submit: () => void submit(), back: () => goBack('/sign-in'), signIn: () => router.replace('/sign-in') },
  };
}

export function useChangePasswordViewModel() {
  const policy = useAuthConfig().password_policy;
  const schema = useMemo(() => makeChangePasswordSchema(policy), [policy]);
  const change = useChangePassword();
  const { control, handleSubmit, formError, setFormError, showError } = useServerForm<ChangePasswordValues>(
    schema,
    { current_password: '', new_password: '', confirm_password: '' },
    ['current_password', 'new_password', 'confirm_password'],
  );
  const password = useWatch({ control, name: 'new_password' });
  const submit = handleSubmit((v) => {
    if (change.isPending) return;
    setFormError(null);
    change.mutate(v, { onError: showError });
  });
  return {
    state: { control, policy, password, formError, submitting: change.isPending, done: change.isSuccess },
    actions: { submit: () => void submit(), finish: () => goBack('/') },
  };
}
