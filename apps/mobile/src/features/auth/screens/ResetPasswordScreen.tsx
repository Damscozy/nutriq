import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { PasswordRules } from '../components/PasswordRules';
import { applyServerErrors, useAuthConfig, useResetPassword } from '../hooks';
import { extractResetToken, makeResetSchema, type ResetValues } from '../validation/schemas';

/** Opened from the emailed link (nutriq://reset-password?token=…) or by pasting the link. */
export function ResetPasswordScreen() {
  const { spacing } = useTheme();
  const params = useLocalSearchParams<{ token?: string }>();
  const { config } = useAuthConfig();
  const policy = config.password_policy;
  const schema = useMemo(() => makeResetSchema(policy), [policy]);
  const reset = useResetPassword();
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const fromLink = typeof params.token === 'string' && params.token.length > 0;
  const { control, handleSubmit, setError } = useForm<ResetValues>({
    resolver: zodResolver(schema),
    defaultValues: { token: fromLink ? params.token : '', new_password: '', confirm_password: '' },
  });
  const newPassword = useWatch({ control, name: 'new_password' });
  const onSubmit = handleSubmit((v) => {
    if (reset.isPending) return;
    setFormError(null);
    reset.mutate(
      { ...v, token: extractResetToken(v.token) },
      { onSuccess: () => setDone(true), onError: (e) => setFormError(applyServerErrors(e, setError, ['token', 'new_password', 'confirm_password'])) },
    );
  });

  if (done) {
    return (
      <Screen field="yolk" footer={<Button title="Sign in" onPress={() => router.replace('/sign-in')} />}>
        <Card tone="secondary">
          <Text variant="h2" accessibilityRole="header">
            Password updated
          </Text>
          <Text tone="secondary">For your security we signed you out on every device. Sign in with your new password.</Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen field="yolk" keyboard footer={<Button title="Set new password" loading={reset.isPending} onPress={() => void onSubmit()} />}>
      <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Choose a new password
        </Text>
        <Text tone="secondary">{fromLink ? 'Your reset link is ready.' : 'Paste the reset link from your email.'} Links work once and expire after 30 minutes.</Text>
      </View>
      <FormError message={formError} />
      {fromLink ? null : <FormField control={control} name="token" label="Reset link" autoCapitalize="none" autoCorrect={false} />}
      <FormField control={control} name="new_password" label="New password" secureTextEntry secureToggle autoComplete="new-password" textContentType="newPassword" />
      <PasswordRules password={newPassword} policy={policy} />
      <FormField
        control={control}
        name="confirm_password"
        label="Confirm new password"
        secureTextEntry
        secureToggle
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={() => void onSubmit()}
      />
    </Screen>
  );
}
