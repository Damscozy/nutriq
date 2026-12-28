import { router } from 'expo-router';

export function useWelcomeViewModel() {
  return { actions: { signUp: () => router.push('/sign-up'), signIn: () => router.push('/sign-in') } };
}
