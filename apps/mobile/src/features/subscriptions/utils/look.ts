import type { StickerName } from '@/components/ui/Sticker';
import type { FieldName } from '@/theme';
import type { PaywallTrigger } from '../types';

/** The paywall wears the colour of the area that opened it (docs/design-style.md, rule 5). */
export const TRIGGER_LOOK: Record<PaywallTrigger, { field: FieldName; sticker: StickerName }> = {
  profile: { field: 'peach', sticker: 'star' },
  locked_feature: { field: 'yolk', sticker: 'star' },
  ai_limit: { field: 'lilac', sticker: 'chat' },
  advanced_plan: { field: 'leaf', sticker: 'calendar' },
  progress_insights: { field: 'sky', sticker: 'search' },
  progress_reports: { field: 'sky', sticker: 'chart' },
  after_days: { field: 'yolk', sticker: 'star' },
  manual: { field: 'yolk', sticker: 'star' },
};

const FEATURE_STICKER: Record<string, StickerName> = {
  ai_chat: 'chat',
  advanced_meal_plans: 'calendar',
  nutrition_insights: 'search',
  advanced_progress_reports: 'chart',
};

export function featureSticker(code: string): StickerName {
  return FEATURE_STICKER[code] ?? 'check';
}
