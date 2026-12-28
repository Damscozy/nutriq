import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { errorMessage } from '@/core/domain/errors';
import { AuthHeader } from '../components/AuthHeader';
import { applyServerErrors, useResendVerification, useVerifyEmail } from '../queries';
import { useSessionStore } from '../state/session-store';
import { codeSchema, type CodeValues } from '../../domain/validators/schemas';

const RESEND_COOLDOWN = 60;

export function VerifyEmailScreen() {
  const user = useSessionStore((s) => s.user);
  const signOut = useSessionStore((s) => s.signOut);
  const verify = useVerifyEmail();
  const resend = useResendVerification();
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const { control, handleSubmit, setError } = useForm<CodeValues>({ resolver: zodResolver(codeSchema), defaultValues: { code: '' } });
  const onSubmit = handleSubmit((v) => {
    if (verify.isPending) return;
    setFormError(null);
    verify.mutate(v.code, { onError: (e) => setFormError(applyServerErrors(e, setError, ['code'])) });
  });
  return (
    <Screen
      field="yolk"
      keyboard
      stage={<AuthHeader title="Check your email" subtitle={`We sent a 6-digit code to ${user?.email ?? 'your email'}. If you can’t find it, look in spam.`} />}
      footer={
        <>
          <Button title="Verify email" loading={verify.isPending} onPress={() => void onSubmit()} />
          <Button
            title={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            variant="ghost"
            disabled={cooldown > 0}
            loading={resend.isPending}
            onPress={() =>
              resend.mutate(undefined, {
                onSuccess: () => {
                  setNotice('A new code is on its way.');
                  setCooldown(RESEND_COOLDOWN);
                },
                onError: (e) => setFormError(errorMessage(e)),
              })
            }
          />
        </>
      }>
      <FormError message={formError} />
      {notice ? <Text tone="primary">{notice}</Text> : null}
      <FormField control={control} name="code" label="Verification code" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" textContentType="oneTimeCode" style={{ fontSize: 28, lineHeight: 36, letterSpacing: 10, textAlign: 'center' }} onSubmitEditing={() => void onSubmit()} />
      <Button title="Use a different account" variant="ghost" size="sm" fullWidth={false} onPress={() => void signOut()} />
    </Screen>
  );
}
