import { errorMessage } from '@/core/domain/errors';
import { useAssistantStatus } from '@/features/assistant/presentation/queries';
import { upgradeTriggerFor } from '@/features/subscriptions/domain/usecases/upgradeErrors';
import { useSubscription } from '@/features/subscriptions/presentation/hooks/useSubscription';

import type { Period } from '../../domain/repositories/ProgressRepository';
import { useInsights } from '../queries';

/** `off`: the server has no AI. `locked` and `monthLocked`: part of a paid plan. */
export type InsightsAccess = 'off' | 'locked' | 'monthLocked' | 'open';

export function useInsightsViewModel(period: Period) {
  const ai = useAssistantStatus();
  const insights = useInsights();
  const sub = useSubscription();
  const trigger = upgradeTriggerFor(insights.error);
  let access: InsightsAccess = 'open';
  if (ai.data && !ai.data.configured) access = 'off';
  else if ((sub.status && !sub.hasEntitlement('nutrition_insights')) || trigger === 'progress_insights') access = 'locked';
  else if (period === 'month' && trigger === 'progress_reports') access = 'monthLocked';
  return {
    state: { access, insights: insights.data, loading: insights.isPending, error: insights.error ? errorMessage(insights.error) : null },
    actions: { load: () => insights.mutate(period) },
  };
}
