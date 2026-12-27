import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { AuthHeader } from '../components/AuthHeader';
import { BiometricSignIn } from '../components/BiometricSignIn';
import { GoogleButton } from '../components/GoogleButton';
import { applyServerErrors, useSignIn } from '../hooks';
import { signInSchema, type SignInValues } from '../validation/schemas';

export function SignInScreen() {
  const { spacing } = useTheme();
  const signIn = useSignIn();
  const [formError, setFormError] = useState<string | null>(null);
  const [onPassword, setOnPassword] = useState(false);
  const { control, handleSubmit, setError } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });
  const onSubmit = handleSubmit((v) => {
    if (signIn.isPending) return;
    setFormError(null);
    signIn.mutate(v, { onError: (e) => setFormError(applyServerErrors(e, setError, ['email', 'password'])) });
  });
  return (
    <Screen field="yolk" keyboard footer={<Button title="Sign in" loading={signIn.isPending} onPress={() => void onSubmit()} />}>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {/* Rodo shuts its eyes while the password is typed. */}
      <AuthHeader title="Welcome back" subtitle="Sign in to continue with your plan." mood={onPassword ? 'peek' : 'happy'} />
      <BiometricSignIn />
      <FormError message={formError} />
      <FormField control={control} name="email" label="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
      <FormField
        control={control}
        name="password"
        label="Password"
        secureTextEntry
        secureToggle
        autoComplete="current-password"
        onFocus={() => setOnPassword(true)}
        onBlur={() => setOnPassword(false)}
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void onSubmit()}
      />
      <Link href="/forgot-password" style={{ alignSelf: 'flex-end', paddingVertical: spacing.sm }}>
        <Text variant="label" tone="primary">
          Forgot password?
        </Text>
      </Link>
      <GoogleButton />
      <Link href="/sign-up" style={{ alignSelf: 'center', paddingVertical: spacing.sm }}>
        <Text variant="label" tone="primary">
          New to NutriQ? Create an account
        </Text>
      </Link>
    </Screen>
  );
}
