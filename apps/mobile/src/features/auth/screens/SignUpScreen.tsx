import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router, Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { BackHandler, View, type TextInput } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Appear, type AppearFrom } from '@/components/ui/motion';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { OnboardingProgress } from '@/features/onboarding/components/chrome';
import { ApiError } from '@/services/api/errors';
import { useTheme } from '@/theme';
import { AuthHeader } from '../components/AuthHeader';
import { GoogleButton } from '../components/GoogleButton';
import { PasswordRules } from '../components/PasswordRules';
import { TermsCheckbox } from '../components/TermsCheckbox';
import { applyServerErrors, useAuthConfig, useRegister } from '../hooks';
import { makeRegisterSchema, type RegisterValues } from '../validation/schemas';

const FIELDS = ['full_name', 'email', 'password', 'confirm_password', 'accept_terms'] as const;

/** Two short steps, so each fits the screen with the keyboard open: who you are, then your password. */
export function SignUpScreen() {
  const { spacing } = useTheme();
  const { config } = useAuthConfig();
  const policy = config.password_policy;
  const schema = useMemo(() => makeRegisterSchema(policy), [policy]);
  const register = useRegister();
  const [{ step, from }, setPage] = useState<{ step: 1 | 2; from: AppearFrom }>({ step: 1, from: 'below' });
  const setStep = (s: 1 | 2) => setPage({ step: s, from: s === 2 ? 'right' : 'left' });
  const [onPassword, setOnPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const emailInput = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmInput = useRef<ComponentRef<typeof TextInput>>(null);
  const { control, handleSubmit, setError, trigger } = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: '', email: '', password: '', confirm_password: '', accept_terms: false },
  });
  const password = useWatch({ control, name: 'password' });
  const email = useWatch({ control, name: 'email' });

  useEffect(() => {
    if (step === 1) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage({ step: 1, from: 'left' });
      return true;
    });
    return () => sub.remove();
  }, [step]);

  const back = () => {
    if (step === 2) setStep(1);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const next = async () => {
    setFormError(null);
    if (await trigger(['full_name', 'email'])) setStep(2);
  };
  const onSubmit = handleSubmit((v) => {
    if (register.isPending) return;
    setFormError(null);
    register.mutate(v, {
      onError: (e) => {
        setFormError(applyServerErrors(e, setError, FIELDS));
        if (e instanceof ApiError && (e.code === 'EMAIL_TAKEN' || 'email' in e.details || 'full_name' in e.details)) setStep(1);
      },
    });
  });
  const focus = { onFocus: () => setOnPassword(true), onBlur: () => setOnPassword(false) };

  return (
    <Screen
      page={step}
      field="yolk"
      keyboard
      footer={
        step === 1 ? (
          <Button title="Continue" onPress={() => void next()} />
        ) : (
          <Button title="Create account" loading={register.isPending} onPress={() => void onSubmit()} />
        )
      }>
      {/* Swiping back on step 2 would close sign-up and lose what was typed. */}
      <Stack.Screen options={{ gestureEnabled: step === 1 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button title="Back" variant="ghost" fullWidth={false} size="sm" onPress={back} />
        <OnboardingProgress step={step} total={2} />
      </View>
      <Appear key={step} from={from} style={{ gap: spacing.lg }}>
      {step === 1 ? (
        <>
          <AuthHeader title="Create your account" subtitle="We’ll send a 6-digit code to confirm your email." />
          <FormError message={formError} />
          <FormField
            control={control}
            name="full_name"
            label="Full name"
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
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
            onSubmitEditing={() => void next()}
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
          <AuthHeader title="Choose a password" subtitle={`For ${email.trim()}`} mood={onPassword ? 'peek' : 'happy'} />
          <FormError message={formError} />
          <FormField
            {...focus}
            control={control}
            name="password"
            label="Password"
            secureTextEntry
            secureToggle
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => confirmInput.current?.focus()}
          />
          <PasswordRules password={password} policy={policy} />
          <FormField
            {...focus}
            ref={confirmInput}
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
        </>
      )}
      </Appear>
    </Screen>
  );
}
