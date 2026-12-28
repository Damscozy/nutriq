import { signInSchema, type SignInValues } from '../../domain/validators/schemas';
import { useSignIn } from '../queries';
import { goBack } from './goBack';
import { useServerForm } from './useServerForm';

export function useSignInViewModel() {
  const signIn = useSignIn();
  const { control, handleSubmit, formError, setFormError, showError } = useServerForm<SignInValues>(signInSchema, { email: '', password: '' }, ['email', 'password']);
  const submit = handleSubmit((v) => {
    if (signIn.isPending) return;
    setFormError(null);
    signIn.mutate(v, { onError: showError });
  });
  return { state: { control, formError, submitting: signIn.isPending }, actions: { submit: () => void submit(), back: () => goBack('/') } };
}
