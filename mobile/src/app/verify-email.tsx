import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button, Screen, Text } from '@/components/ui';
import { applyServerErrors, useResendVerification, useVerifyEmail } from '@/features/auth/hooks';
import { codeSchema, type CodeValues } from '@/features/auth/schemas';
import { errorMessage } from '@/services/api/errors';
import { useSessionStore } from '@/stores/session-store';
import { useTheme } from '@/theme';

const RESEND_COOLDOWN = 60;

export default function VerifyEmail() {
  const { spacing } = useTheme();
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
    setFormError(null);
    verify.mutate(v.code, { onError: (e) => setFormError(applyServerErrors(e, setError, ['code'])) });
  });
  return (
    <Screen
      keyboard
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
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Check your email
        </Text>
        <Text tone="secondary">We sent a 6-digit code to {user?.email ?? 'your email'}. Enter it below to confirm your account.</Text>
      </View>
      <FormError message={formError} />
      {notice ? <Text tone="primary">{notice}</Text> : null}
      <FormField control={control} name="code" label="Verification code" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" textContentType="oneTimeCode" onSubmitEditing={() => void onSubmit()} />
      <Button title="Use a different account" variant="ghost" size="sm" fullWidth={false} onPress={() => void signOut()} />
    </Screen>
  );
}
