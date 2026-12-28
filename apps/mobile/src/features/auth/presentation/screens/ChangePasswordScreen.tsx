import { zodResolver } from '@hookform/resolvers/zod';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { PasswordRules } from '../components/PasswordRules';
import { applyServerErrors, useAuthConfig, useChangePassword } from '../queries';
import { makeChangePasswordSchema, type ChangePasswordValues } from '../../domain/validators/schemas';

export function ChangePasswordScreen() {
  const { config } = useAuthConfig();
  const policy = config.password_policy;
  const schema = useMemo(() => makeChangePasswordSchema(policy), [policy]);
  const change = useChangePassword();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError } = useForm<ChangePasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { current_password: '', new_password: '', confirm_password: '' },
  });
  const newPassword = useWatch({ control, name: 'new_password' });
  const onSubmit = handleSubmit((v) => {
    if (change.isPending) return;
    setFormError(null);
    change.mutate(v, { onError: (e) => setFormError(applyServerErrors(e, setError, ['current_password', 'new_password', 'confirm_password'])) });
  });
  const header = <Stack.Screen options={{ headerShown: true, title: 'Change password' }} />;

  if (change.isSuccess) {
    return (
      <Screen edges={['bottom']} footer={<Button title="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}>
        {header}
        <Card tone="secondary">
          <Text variant="h2" accessibilityRole="header">
            Password updated
          </Text>
          <Text tone="secondary">You are still signed in here. Your other devices were signed out.</Text>
        </Card>
      </Screen>
    );
  }
  return (
    <Screen keyboard edges={['bottom']} footer={<Button title="Change password" loading={change.isPending} onPress={() => void onSubmit()} />}>
      {header}
      <FormError message={formError} />
      <FormField control={control} name="current_password" label="Current password" secureTextEntry secureToggle autoComplete="current-password" textContentType="password" />
      <FormField control={control} name="new_password" label="New password" secureTextEntry secureToggle autoComplete="new-password" textContentType="newPassword" />
      <PasswordRules password={newPassword} policy={policy} />
      <FormField control={control} name="confirm_password" label="Confirm new password" secureTextEntry secureToggle autoComplete="new-password" textContentType="newPassword" onSubmitEditing={() => void onSubmit()} />
    </Screen>
  );
}
