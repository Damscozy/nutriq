import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button, Screen, Text } from '@/components/ui';
import { useForgotPassword } from '@/features/auth/hooks';
import { forgotSchema, type ForgotValues } from '@/features/auth/schemas';
import { errorMessage } from '@/services/api/errors';
import { useTheme } from '@/theme';

export default function ForgotPassword() {
  const { spacing } = useTheme();
  const forgot = useForgotPassword();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });
  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    forgot.mutate(v.email, {
      onSuccess: () => router.push({ pathname: '/reset-password', params: { email: v.email.trim() } }),
      onError: (e) => setFormError(errorMessage(e)),
    });
  });
  return (
    <Screen keyboard footer={<Button title="Send reset code" loading={forgot.isPending} onPress={() => void onSubmit()} />}>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => router.back()} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Reset your password
        </Text>
        <Text tone="secondary">Enter your email. If an account exists, we’ll send a 6-digit code.</Text>
      </View>
      <FormError message={formError} />
      <FormField control={control} name="email" label="Email" autoCapitalize="none" keyboardType="email-address" autoComplete="email" onSubmitEditing={() => void onSubmit()} />
    </Screen>
  );
}
