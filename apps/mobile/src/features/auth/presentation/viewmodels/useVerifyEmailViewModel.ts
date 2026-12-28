import { useEffect, useState } from 'react';

import { errorMessage } from '@/core/domain/errors';

import { codeSchema, type CodeValues } from '../../domain/validators/schemas';
import { useResendVerification, useVerifyEmail } from '../queries';
import { useSessionStore } from '../state/session-store';
import { useServerForm } from './useServerForm';

const RESEND_COOLDOWN = 60;

export function useVerifyEmailViewModel() {
  const email = useSessionStore((s) => s.user?.email);
  const signOut = useSessionStore((s) => s.signOut);
  const verify = useVerifyEmail();
  const resend = useResendVerification();
  const { control, handleSubmit, formError, setFormError, showError } = useServerForm<CodeValues>(codeSchema, { code: '' }, ['code']);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const submit = handleSubmit((v) => {
    if (verify.isPending) return;
    setFormError(null);
    verify.mutate(v.code, { onError: showError });
  });
  return {
    state: { control, email: email ?? 'your email', formError, notice, cooldown, submitting: verify.isPending, resending: resend.isPending },
    actions: {
      submit: () => void submit(),
      resend: () =>
        resend.mutate(undefined, {
          onSuccess: () => {
            setNotice('A new code is on its way.');
            setCooldown(RESEND_COOLDOWN);
          },
          onError: (e) => setFormError(errorMessage(e)),
        }),
      useAnotherAccount: () => void signOut(),
    },
  };
}
