import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Mascot } from '@/components/ui/Mascot';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import { BiometricSignIn } from '../components/BiometricSignIn';
import { Divider } from '../components/Divider';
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
  const { tight } = useResponsive();
  const onSubmit = handleSubmit((v) => {
    if (signIn.isPending) return;
    setFormError(null);
    signIn.mutate(v, { onError: (e) => setFormError(applyServerErrors(e, setError, ['email', 'password'])) });
  });
  return (
    <Screen field="yolk" keyboard footer={<Button title="Sign in" loading={signIn.isPending} onPress={() => void onSubmit()} />}>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="h1" accessibilityRole="header">
            Welcome back
          </Text>
          <Text tone="secondary">Sign in to continue with your plan.</Text>
        </View>
        {/* Rodo shuts its eyes while the password is typed. */}
        <Mascot size={tight ? 80 : 112} mood={onPassword ? 'peek' : 'happy'} />
      </View>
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
      <Divider label="or" />
      <GoogleButton />
      <Link href="/sign-up" style={{ alignSelf: 'center', paddingVertical: spacing.sm }}>
        <Text variant="label" tone="primary">
          New to NutriQ? Create an account
        </Text>
      </Link>
    </Screen>
  );
}
