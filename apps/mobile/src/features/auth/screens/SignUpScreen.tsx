import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { Divider } from '../components/Divider';
import { GoogleButton } from '../components/GoogleButton';
import { PasswordRules } from '../components/PasswordRules';
import { TermsCheckbox } from '../components/TermsCheckbox';
import { applyServerErrors, useAuthConfig, useRegister } from '../hooks';
import { makeRegisterSchema, type RegisterValues } from '../validation/schemas';

const FIELDS = ['full_name', 'email', 'password', 'confirm_password', 'accept_terms'] as const;

export function SignUpScreen() {
  const { spacing } = useTheme();
  const { config } = useAuthConfig();
  const policy = config.password_policy;
  const schema = useMemo(() => makeRegisterSchema(policy), [policy]);
  const register = useRegister();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError } = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: '', email: '', password: '', confirm_password: '', accept_terms: false },
  });
  const password = useWatch({ control, name: 'password' });
  const accepted = useWatch({ control, name: 'accept_terms' });
  const onSubmit = handleSubmit((v) => {
    if (register.isPending) return;
    setFormError(null);
    register.mutate(v, { onError: (e) => setFormError(applyServerErrors(e, setError, FIELDS)) });
  });
  return (
    <Screen field="yolk" keyboard footer={<Button title="Create account" loading={register.isPending} onPress={() => void onSubmit()} />}>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Create your account
        </Text>
        <Text tone="secondary">We’ll send a 6-digit code to confirm your email.</Text>
      </View>
      <FormError message={formError} />
      <FormField control={control} name="full_name" label="Full name" autoComplete="name" textContentType="name" autoCapitalize="words" returnKeyType="next" />
      <FormField control={control} name="email" label="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
      <FormField control={control} name="password" label="Password" secureTextEntry secureToggle autoComplete="new-password" textContentType="newPassword" returnKeyType="next" />
      <PasswordRules password={password} policy={policy} />
      <FormField
        control={control}
        name="confirm_password"
        label="Confirm password"
        secureTextEntry
        secureToggle
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
      />
      <Controller
        control={control}
        name="accept_terms"
        render={({ field, fieldState }) => <TermsCheckbox checked={field.value} onChange={field.onChange} error={fieldState.error?.message} />}
      />
      <Text variant="caption" tone="secondary">
        Your dietary and health information is treated as sensitive personal data. You can export or delete it at any time from your profile.
      </Text>
      <Divider label="or" />
      <GoogleButton acceptTerms={accepted} />
      <Link href="/sign-in" style={{ alignSelf: 'center', paddingVertical: spacing.sm }}>
        <Text variant="label" tone="primary">
          Already have an account? Sign in
        </Text>
      </Link>
    </Screen>
  );
}
