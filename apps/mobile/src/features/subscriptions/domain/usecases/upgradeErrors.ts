import { isApiError } from '@/core/domain/errors';
import type { PaywallTrigger } from '../models/subscription';

/** Maps a server entitlement error to the paywall trigger that explains it, or null for other errors. */
export function upgradeTriggerFor(e: unknown): PaywallTrigger | null {
  if (!isApiError(e)) return null;
  if (e.code === 'AI_LIMIT_REACHED') return 'ai_limit';
  if (e.code !== 'PREMIUM_REQUIRED') return null;
  switch (e.details.entitlement) {
    case 'advanced_meal_plans':
      return 'advanced_plan';
    case 'nutrition_insights':
      return 'progress_insights';
    case 'advanced_progress_reports':
      return 'progress_reports';
    default:
      return 'locked_feature';
  }
}
