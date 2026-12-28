import type { StickerName } from '@/components/ui/Sticker';
import type { FieldName } from '@/theme';
import type { PaywallTrigger } from '../domain/models/subscription';

interface Look {
  field: FieldName;
  sticker: StickerName;
}

/** The paywall wears the colour of the area that opened it (docs/design-style.md, rule 5). */
export const TRIGGER_LOOK: Record<PaywallTrigger, Look> = {
  profile: { field: 'peach', sticker: 'star' },
  locked_feature: { field: 'yolk', sticker: 'target' },
  ai_limit: { field: 'lilac', sticker: 'chat' },
  advanced_plan: { field: 'leaf', sticker: 'calendar' },
  progress_insights: { field: 'sky', sticker: 'search' },
  progress_reports: { field: 'sky', sticker: 'chart' },
  after_days: { field: 'yolk', sticker: 'target' },
  manual: { field: 'yolk', sticker: 'target' },
};

const FEATURE_LOOK: Record<string, Look> = {
  ai_chat: TRIGGER_LOOK.ai_limit,
  advanced_meal_plans: TRIGGER_LOOK.advanced_plan,
  nutrition_insights: TRIGGER_LOOK.progress_insights,
  advanced_progress_reports: TRIGGER_LOOK.progress_reports,
};

export function featureLook(code: string): Look {
  return FEATURE_LOOK[code] ?? { field: 'peach', sticker: 'check' };
}
