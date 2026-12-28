
import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { AuthHeader } from '../components/AuthHeader';
import { useForgotPasswordViewModel } from '../viewmodels/usePasswordViewModels';

export function ForgotPasswordScreen() {
  const { state, actions } = useForgotPasswordViewModel();
  const { sentTo } = state;
  return (
    <Screen
      field="yolk"
      keyboard
      top={<Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={actions.back} />}
      stage={<AuthHeader title="Reset your password" subtitle="Enter the email you signed up with. If an account exists, we’ll email a link that works for 30 minutes." />}
      footer={
        sentTo ? (
          <Button title="I have a reset link" onPress={actions.enterLink} />
        ) : (
          <Button title="Send reset link" loading={state.submitting} onPress={actions.submit} />
        )
      }>
      <FormError message={state.formError} />
      {sentTo ? (
        <Card tone="secondary">
          <Text variant="bodyStrong">Check your inbox</Text>
          <Text tone="secondary">
            If {sentTo} has a NutriQ account, a reset link is on its way. Open it on this phone, or paste it on the next screen.
          </Text>
        </Card>
      ) : (
        <FormField control={state.control} name="email" label="Email" icon="mail" autoCapitalize="none" keyboardType="email-address" autoComplete="email" onSubmitEditing={actions.submit} />
      )}
    </Screen>
  );
}
