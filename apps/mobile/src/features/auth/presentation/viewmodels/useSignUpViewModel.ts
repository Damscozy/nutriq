import { useEffect, useMemo, useState } from 'react';
import { useWatch } from 'react-hook-form';
import { BackHandler } from 'react-native';

import { belongsToFirstStep } from '../../domain/usecases/auth';
import { makeRegisterSchema, type RegisterValues } from '../../domain/validators/schemas';
import { useAuthConfig, useRegister } from '../queries';
import { goBack } from './goBack';
import { useServerForm } from './useServerForm';

const FIELDS = ['full_name', 'email', 'password', 'confirm_password', 'accept_terms'] as const;

/** Two short steps: who you are, then your password. */
export function useSignUpViewModel() {
  const policy = useAuthConfig().password_policy;
  const schema = useMemo(() => makeRegisterSchema(policy), [policy]);
  const register = useRegister();
  const [step, setStep] = useState<1 | 2>(1);
  const { control, handleSubmit, trigger, formError, setFormError, showError } = useServerForm<RegisterValues>(
    schema,
    { full_name: '', email: '', password: '', confirm_password: '', accept_terms: false },
    FIELDS,
  );
  const password = useWatch({ control, name: 'password' });
  const email = useWatch({ control, name: 'email' });

  useEffect(() => {
    if (step === 1) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep(1);
      return true;
    });
    return () => sub.remove();
  }, [step]);

  const submit = handleSubmit((v) => {
    if (register.isPending) return;
    setFormError(null);
    register.mutate(v, {
      onError: (e) => {
        showError(e);
        if (belongsToFirstStep(e)) setStep(1);
      },
    });
  });
  const next = async () => {
    setFormError(null);
    if (await trigger(['full_name', 'email'])) setStep(2);
  };
  return {
    state: { control, step, policy, password, email: email.trim(), formError, submitting: register.isPending },
    actions: {
      back: () => (step === 2 ? setStep(1) : goBack('/')),
      next: () => void next(),
      submit: () => void submit(),
    },
  };
}
