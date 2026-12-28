import { useSubscriptionLifecycle } from '../viewmodels/useSubscriptionLifecycle';

/** Renders nothing; runs the lifecycle only while someone is signed in. */
export function SubscriptionLifecycle() {
  useSubscriptionLifecycle();
  return null;
}
