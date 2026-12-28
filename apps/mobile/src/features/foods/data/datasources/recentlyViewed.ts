import { readJSON, StorageKeys, writeJSON } from '@/services/storage/async';

/**
 * Recently viewed foods, kept on this device only (ids and names of public catalogue foods; nothing personal
 * beyond what the user looked at). Capped at 12 entries.
 */
export interface RecentlyViewedFood {
  id: string;
  name: string;
  viewed_at: string;
}

/** Cleared on sign-out with the query cache. */
export const RECENTLY_VIEWED_KEY = StorageKeys.recentlyViewedFoods;
export const RECENTLY_VIEWED_MAX = 12;

export async function readRecentlyViewed(): Promise<RecentlyViewedFood[]> {
  const list = await readJSON<RecentlyViewedFood[]>(RECENTLY_VIEWED_KEY);
  return Array.isArray(list) ? list : [];
}

export function addViewed(list: RecentlyViewedFood[], food: { id: string; name: string }, now = new Date()): RecentlyViewedFood[] {
  return [{ id: food.id, name: food.name, viewed_at: now.toISOString() }, ...list.filter((f) => f.id !== food.id)].slice(0, RECENTLY_VIEWED_MAX);
}

export async function recordViewed(food: { id: string; name: string }): Promise<RecentlyViewedFood[]> {
  const next = addViewed(await readRecentlyViewed(), food);
  await writeJSON(RECENTLY_VIEWED_KEY, next);
  return next;
}

export async function clearRecentlyViewed(): Promise<void> {
  await writeJSON(RECENTLY_VIEWED_KEY, []);
}
