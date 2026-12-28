import { Link, Stack } from 'expo-router';
import { useRef, type ComponentRef } from 'react';
import { Controller } from 'react-hook-form';
import { View, type TextInput } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Appear } from '@/components/ui/motion';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { StepDashes } from '@/components/ui/StepHeader';
import { useTheme } from '@/theme';
import { AuthHeader, usePeek } from '../components/AuthHeader';
import { GoogleButton } from '../components/GoogleButton';
import { PasswordRules } from '../components/PasswordRules';
import { TermsCheckbox } from '../components/TermsCheckbox';
import { useSignUpViewModel } from '../viewmodels/useSignUpViewModel';

/** Two short steps, so each fits the screen with the keyboard open: who you are, then your password. */
export function SignUpScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useSignUpViewModel();
  const { control, step } = state;
  const peek = usePeek();
  const emailInput = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmInput = useRef<ComponentRef<typeof TextInput>>(null);

  return (
    <Screen
      page={step}
      field="yolk"
      keyboard
      top={
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.lg }}>
          <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={actions.back} />
          <StepDashes step={step} total={2} />
        </View>
      }
      stage={
        step === 1 ? (
          <AuthHeader title="Create your account" subtitle="We’ll send a 6-digit code to confirm your email." />
        ) : (
          <AuthHeader title="Choose a password" subtitle={`For ${state.email}`} mood={peek.mood} />
        )
      }
      footer={
        step === 1 ? (
          <Button title="Continue" onPress={actions.next} />
        ) : (
          <Button title="Create account" loading={state.submitting} onPress={actions.submit} />
        )
      }>
      {/* Swiping back on step 2 would close sign-up and lose what was typed. */}
      <Stack.Screen options={{ gestureEnabled: step === 1 }} />
      <Appear key={step} style={{ gap: spacing.lg }}>
        {step === 1 ? (
          <>
            <FormError message={state.formError} />
            <FormField
              control={control}
              name="full_name"
              label="Full name"
              icon="person"
              autoComplete="name"
              textContentType="name"
              autoCapitalize="words"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => emailInput.current?.focus()}
            />
            <FormField
              ref={emailInput}
              control={control}
              name="email"
              label="Email"
              icon="mail"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="next"
              onSubmitEditing={actions.next}
            />
            <GoogleButton />
            <Link href="/sign-in" style={{ alignSelf: 'center', paddingVertical: spacing.sm }}>
              <Text variant="label" tone="primary">
                Already have an account? Sign in
              </Text>
            </Link>
          </>
        ) : (
          <>
            <FormError message={state.formError} />
            <FormField
              {...peek.field}
              control={control}
              name="password"
              label="Password"
              icon="lock"
              secureTextEntry
              secureToggle
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => confirmInput.current?.focus()}
            />
            <PasswordRules password={state.password} policy={state.policy} />
            <FormField
              {...peek.field}
              ref={confirmInput}
              control={control}
              name="confirm_password"
              label="Confirm password"
              icon="lock"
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
          </>
        )}
      </Appear>
    </Screen>
  );
}
