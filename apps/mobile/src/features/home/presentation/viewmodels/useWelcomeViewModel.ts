import { router } from 'expo-router';

import { useOnboardingStore } from '@/features/onboarding/presentation/state/onboarding-store';

/** The greeting shown once, right after "Complete My Profile". */
export function useWelcomeViewModel() {
  const visible = useOnboardingStore((s) => s.welcomePending);
  const dismiss = useOnboardingStore((s) => s.dismissWelcome);
  return {
    state: { visible },
    actions: {
      dismiss,
      createPlan: () => {
        dismiss();
        router.push('/plan/generate');
      },
    },
  };
}
