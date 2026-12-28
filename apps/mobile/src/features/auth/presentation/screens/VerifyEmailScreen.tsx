
import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { AuthHeader } from '../components/AuthHeader';

import { useVerifyEmailViewModel } from '../viewmodels/useVerifyEmailViewModel';

export function VerifyEmailScreen() {
  const { state, actions } = useVerifyEmailViewModel();
  const { cooldown, notice } = state;
  return (
    <Screen
      field="yolk"
      keyboard
      stage={<AuthHeader title="Check your email" subtitle={`We sent a 6-digit code to ${state.email}. If you can’t find it, look in spam.`} />}
      footer={
        <>
          <Button title="Verify email" loading={state.submitting} onPress={actions.submit} />
          <Button
            title={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            variant="ghost"
            disabled={cooldown > 0}
            loading={state.resending}
            onPress={actions.resend}
          />
        </>
      }>
      <FormError message={state.formError} />
      {notice ? <Text tone="primary">{notice}</Text> : null}
      <FormField control={state.control} name="code" label="Verification code" icon="key" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" textContentType="oneTimeCode" style={{ fontSize: 28, lineHeight: 36, letterSpacing: 10, textAlign: 'center' }} onSubmitEditing={actions.submit} />
      <Button title="Use a different account" variant="ghost" size="sm" fullWidth={false} onPress={actions.useAnotherAccount} />
    </Screen>
  );
}
