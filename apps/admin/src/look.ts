import { createContext } from 'react';

import type { StickerName } from './Rodo';

export type FieldName = 'yolk' | 'leaf' | 'lilac' | 'sky' | 'peach';
export interface Look {
  field: FieldName;
  sticker: StickerName;
}

/** The colour and picture of the page that is open. Its header, empty lists and sheets wear them. */
export const LookContext = createContext<Look>({ field: 'yolk', sticker: 'plate' });
