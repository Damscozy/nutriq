import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { errorMessage } from '@/services/api/errors';
import { useTheme } from '@/theme';
import { useForgotPassword } from '../hooks';
import { forgotSchema, type ForgotValues } from '../validation/schemas';

export function ForgotPasswordScreen() {
  const { spacing } = useTheme();
  const forgot = useForgotPassword();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { control, handleSubmit } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });
  const onSubmit = handleSubmit((v) => {
    if (forgot.isPending) return;
    setFormError(null);
    forgot.mutate(v.email, { onSuccess: () => setSentTo(v.email.trim()), onError: (e) => setFormError(errorMessage(e)) });
  });
  return (
    <Screen
      field="yolk"
      keyboard
      footer={
        sentTo ? (
          <Button title="I have a reset link" onPress={() => router.push('/reset-password')} />
        ) : (
          <Button title="Send reset link" loading={forgot.isPending} onPress={() => void onSubmit()} />
        )
      }>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Reset your password
        </Text>
        <Text tone="secondary">Enter the email you signed up with. If an account exists, we’ll email a link that works for 30 minutes.</Text>
      </View>
      <FormError message={formError} />
      {sentTo ? (
        <Card tone="secondary">
          <Text variant="bodyStrong">Check your inbox</Text>
          <Text tone="secondary">
            If {sentTo} has a NutriQ account, a reset link is on its way. Open it on this phone, or paste it on the next screen.
          </Text>
        </Card>
      ) : (
        <FormField control={control} name="email" label="Email" autoCapitalize="none" keyboardType="email-address" autoComplete="email" onSubmitEditing={() => void onSubmit()} />
      )}
    </Screen>
  );
}
