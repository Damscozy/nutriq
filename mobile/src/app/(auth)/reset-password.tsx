import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button, Card, Screen, Text } from '@/components/ui';
import { applyServerErrors, useResetPassword } from '@/features/auth/hooks';
import { resetSchema, type ResetValues } from '@/features/auth/schemas';
import { useTheme } from '@/theme';

export default function ResetPassword() {
  const { spacing } = useTheme();
  const params = useLocalSearchParams<{ email?: string }>();
  const reset = useResetPassword();
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { control, handleSubmit, setError } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { email: params.email ?? '', code: '', new_password: '', confirm: '' },
  });
  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    reset.mutate(v, {
      onSuccess: () => setDone(true),
      onError: (e) => setFormError(applyServerErrors(e, setError, ['email', 'code', 'new_password'])),
    });
  });
  if (done) {
    return (
      <Screen footer={<Button title="Sign in" onPress={() => router.replace('/sign-in')} />}>
        <Card tone="secondary">
          <Text variant="h2">Password updated</Text>
          <Text tone="secondary">For your security, you’ve been signed out on all devices. Sign in with your new password.</Text>
        </Card>
      </Screen>
    );
  }
  return (
    <Screen keyboard footer={<Button title="Update password" loading={reset.isPending} onPress={() => void onSubmit()} />}>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => router.back()} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Enter your code
        </Text>
        <Text tone="secondary">Check your email for a 6-digit code. It expires in 15 minutes.</Text>
      </View>
      <FormError message={formError} />
      <FormField control={control} name="email" label="Email" autoCapitalize="none" keyboardType="email-address" />
      <FormField control={control} name="code" label="6-digit code" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" textContentType="oneTimeCode" />
      <FormField control={control} name="new_password" label="New password" secureTextEntry secureToggle autoComplete="new-password" hint="At least 8 characters with a letter and a number" />
      <FormField control={control} name="confirm" label="Confirm new password" secureTextEntry secureToggle onSubmitEditing={() => void onSubmit()} />
    </Screen>
  );
}
