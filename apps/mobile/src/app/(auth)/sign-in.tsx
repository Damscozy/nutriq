import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button, Screen, Text } from '@/components/ui';
import { applyServerErrors, useSignIn } from '@/features/auth/hooks';
import { signInSchema, type SignInValues } from '@/features/auth/schemas';
import { useTheme } from '@/theme';

export default function SignIn() {
  const { spacing } = useTheme();
  const signIn = useSignIn();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });
  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    signIn.mutate(v, { onError: (e) => setFormError(applyServerErrors(e, setError, ['email', 'password'])) });
  });
  return (
    <Screen keyboard footer={<Button title="Sign in" loading={signIn.isPending} onPress={() => void onSubmit()} />}>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => router.back()} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Welcome back
        </Text>
        <Text tone="secondary">Sign in to continue with your plan.</Text>
      </View>
      <FormError message={formError} />
      <FormField control={control} name="email" label="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <FormField control={control} name="password" label="Password" secureTextEntry secureToggle autoComplete="current-password" textContentType="password" onSubmitEditing={() => void onSubmit()} />
      <Link href="/forgot-password" style={{ alignSelf: 'flex-end', paddingVertical: spacing.sm }}>
        <Text variant="label" tone="primary">
          Forgot password?
        </Text>
      </Link>
    </Screen>
  );
}
