import type { StickerName } from '@/components/ui/Sticker';
import type { FieldName } from '@/theme';
import type { MealSlot } from '@/types/api';

/** Each meal slot keeps one sticker and colour everywhere. */
export const SLOT_ART: Record<MealSlot, { sticker: StickerName; field: FieldName }> = {
  breakfast: { sticker: 'egg', field: 'sky' },
  morning_snack: { sticker: 'apple', field: 'leaf' },
  lunch: { sticker: 'rice', field: 'yolk' },
  afternoon_snack: { sticker: 'peanut', field: 'lilac' },
  dinner: { sticker: 'pot', field: 'peach' },
  custom: { sticker: 'plate', field: 'leaf' },
};
