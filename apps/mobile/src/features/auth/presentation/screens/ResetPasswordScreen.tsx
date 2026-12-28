
import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { AuthHeader, usePeek } from '../components/AuthHeader';
import { PasswordRules } from '../components/PasswordRules';
import { useResetPasswordViewModel } from '../viewmodels/usePasswordViewModels';

/** Opened from the emailed link (nutriq://reset-password?token=…) or by pasting the link. */
export function ResetPasswordScreen() {
  const peek = usePeek();
  const { state, actions } = useResetPasswordViewModel();
  const { control, fromLink } = state;

  if (state.done) {
    return (
      <Screen
        field="leaf"
        stage={<AuthHeader title="Password updated" subtitle="Use your new password from now on." mood="laugh" />}
        footer={<Button title="Sign in" onPress={actions.signIn} />}>
        <Text>For your security we signed you out on every device. Sign in with your new password.</Text>
      </Screen>
    );
  }

  return (
    <Screen
      field="yolk"
      keyboard
      top={<Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={actions.back} />}
      stage={<AuthHeader title="Choose a new password" subtitle={`${fromLink ? 'Your reset link is ready.' : 'Paste the reset link from your email.'} Links work once and expire after 30 minutes.`} mood={peek.mood} />}
      footer={<Button title="Set new password" loading={state.submitting} onPress={actions.submit} />}>
      <FormError message={state.formError} />
      {fromLink ? null : <FormField control={control} name="token" label="Reset link" icon="link" keyboardType="url" autoComplete="off" autoCapitalize="none" autoCorrect={false} />}
      <FormField control={control} {...peek.field} name="new_password" label="New password" icon="lock" secureTextEntry secureToggle autoComplete="new-password" textContentType="newPassword" />
      <PasswordRules password={state.password} policy={state.policy} />
      <FormField
        control={control}
        {...peek.field}
        name="confirm_password"
        label="Confirm new password"
        icon="lock"
        secureTextEntry
        secureToggle
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={actions.submit}
      />
    </Screen>
  );
}
