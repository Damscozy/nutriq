import { Link } from 'expo-router';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { AuthHeader, usePeek } from '../components/AuthHeader';
import { BiometricSignIn } from '../components/BiometricSignIn';
import { GoogleButton } from '../components/GoogleButton';
import { useSignInViewModel } from '../viewmodels/useSignInViewModel';

export function SignInScreen() {
  const { spacing } = useTheme();
  const peek = usePeek();
  const { state, actions } = useSignInViewModel();
  const { control } = state;
  return (
    <Screen
      field="yolk"
      keyboard
      top={<Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={actions.back} />}
      stage={<AuthHeader title="Welcome back" subtitle="Sign in to continue with your plan." mood={peek.mood} />}
      footer={<Button title="Sign in" loading={state.submitting} onPress={actions.submit} />}>
      <BiometricSignIn />
      <FormError message={state.formError} />
      <FormField control={control} name="email" label="Email" icon="mail" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
      <FormField
        control={control}
        name="password"
        label="Password"
        icon="lock"
        secureTextEntry
        secureToggle
        autoComplete="current-password"
        {...peek.field}
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={actions.submit}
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
