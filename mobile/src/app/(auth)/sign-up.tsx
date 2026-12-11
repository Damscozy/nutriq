import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button, Screen, Text } from '@/components/ui';
import { applyServerErrors, useSignUp } from '@/features/auth/hooks';
import { signUpSchema, type SignUpValues } from '@/features/auth/schemas';
import { useTheme } from '@/theme';

export default function SignUp() {
  const { spacing } = useTheme();
  const signUp = useSignUp();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { first_name: '', email: '', password: '' },
  });
  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    signUp.mutate(v, { onError: (e) => setFormError(applyServerErrors(e, setError, ['first_name', 'email', 'password'])) });
  });
  return (
    <Screen keyboard footer={<Button title="Create account" loading={signUp.isPending} onPress={() => void onSubmit()} />}>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => router.back()} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Create your account
        </Text>
        <Text tone="secondary">We’ll send a 6-digit code to confirm your email.</Text>
      </View>
      <FormError message={formError} />
      <FormField control={control} name="first_name" label="First name" autoComplete="given-name" textContentType="givenName" />
      <FormField control={control} name="email" label="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <FormField
        control={control}
        name="password"
        label="Password"
        hint="At least 8 characters with a letter and a number"
        secureTextEntry
        secureToggle
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={() => void onSubmit()}
      />
      <Text variant="caption" tone="secondary">
        Your dietary and health information is treated as sensitive personal data. You can export or delete it at any time from your profile.
      </Text>
    </Screen>
  );
}
