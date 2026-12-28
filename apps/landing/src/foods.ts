import type { StickerName } from '../../mobile/src/components/ui/stickerShapes';

export interface Food {
  id: string;
  name: string;
  serving: string;
  sticker: StickerName;
  kcal: number;
  protein: number;
  naira: number;
  peanut?: boolean;
}

/** One serving each, from the app's catalogue (services/api/internal/foods/seeddata/foods.json). A test compares them. */
export const FOODS: Food[] = [
  { id: 'jollof-rice', name: 'Jollof rice', serving: '1 plate', sticker: 'rice', kcal: 375, protein: 7, naira: 1000 },
  { id: 'dodo-fried-plantain', name: 'Dodo', serving: '1 plantain', sticker: 'plantain', kcal: 283, protein: 1.7, naira: 300 },
  { id: 'tilapia-grilled', name: 'Grilled tilapia', serving: '1 fillet', sticker: 'fish', kcal: 192, protein: 39.3, naira: 1050 },
  { id: 'efo-riro', name: 'Efo riro', serving: '1 bowl', sticker: 'pot', kcal: 260, protein: 12, naira: 1000 },
  { id: 'pounded-yam', name: 'Pounded yam', serving: '1 wrap', sticker: 'yam', kcal: 295, protein: 3.8, naira: 625 },
  { id: 'beans-porridge', name: 'Ewa', serving: '1 bowl', sticker: 'beans', kcal: 420, protein: 21, naira: 900 },
  { id: 'beef-suya', name: 'Beef suya', serving: '1 stick', sticker: 'meat', kcal: 260, protein: 28, naira: 1200, peanut: true },
  { id: 'egg-boiled', name: 'Boiled egg', serving: '1 egg', sticker: 'egg', kcal: 78, protein: 6.3, naira: 200 },
];

/** What is on the plate when the page opens. */
export const START = ['jollof-rice', 'dodo-fried-plantain', 'tilapia-grilled'];

export function total(ids: Iterable<string>) {
  const on = new Set(ids);
  const picked = FOODS.filter((f) => on.has(f.id));
  const sum = (key: 'kcal' | 'protein' | 'naira') => Math.round(picked.reduce((n, f) => n + f[key], 0));
  return { kcal: sum('kcal').toLocaleString('en-NG'), protein: `${sum('protein')} g`, naira: `₦${sum('naira').toLocaleString('en-NG')}` };
}
