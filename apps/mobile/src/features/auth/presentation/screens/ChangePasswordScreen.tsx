import { Stack } from 'expo-router';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { PasswordRules } from '../components/PasswordRules';
import { useChangePasswordViewModel } from '../viewmodels/usePasswordViewModels';

export function ChangePasswordScreen() {
  const { state, actions } = useChangePasswordViewModel();
  const { control } = state;
  const header = <Stack.Screen options={{ headerShown: true, title: 'Change password' }} />;

  if (state.done) {
    return (
      <Screen edges={['bottom']} footer={<Button title="Done" onPress={actions.finish} />}>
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
    <Screen keyboard edges={['bottom']} footer={<Button title="Change password" loading={state.submitting} onPress={actions.submit} />}>
      {header}
      <FormError message={state.formError} />
      <FormField control={control} name="current_password" label="Current password" icon="lock" secureTextEntry secureToggle autoComplete="current-password" textContentType="password" />
      <FormField control={control} name="new_password" label="New password" icon="lock" secureTextEntry secureToggle autoComplete="new-password" textContentType="newPassword" />
      <PasswordRules password={state.password} policy={state.policy} />
      <FormField control={control} name="confirm_password" label="Confirm new password" icon="lock" secureTextEntry secureToggle autoComplete="new-password" textContentType="newPassword" onSubmitEditing={actions.submit} />
    </Screen>
  );
}
