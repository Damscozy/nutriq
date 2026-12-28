import type { FoodQuery, RecentlyViewedFood } from '../models/food';
import type { FoodRepository, RecentlyViewedRepository } from '../repositories/FoodRepository';

export const MIN_SEARCH_LENGTH = 2;
export const RECENTLY_VIEWED_MAX = 12;
const PAGE_SIZE = 20;

/** The request behind a catalogue page. `q` stays only when it is long enough to search with. */
export function catalogueRequest(query: FoodQuery): FoodQuery {
  const term = (query.q ?? '').trim();
  return { ...query, q: term.length >= MIN_SEARCH_LENGTH ? term : undefined, limit: PAGE_SIZE, for_me: true };
}

export function addViewed(list: RecentlyViewedFood[], food: { id: string; name: string }, now = new Date()): RecentlyViewedFood[] {
  return [{ id: food.id, name: food.name, viewed_at: now.toISOString() }, ...list.filter((f) => f.id !== food.id)].slice(0, RECENTLY_VIEWED_MAX);
}

export function createFoodUseCases(foods: FoodRepository, viewed: RecentlyViewedRepository) {
  return {
    /** Ranked search when there is a search term, plain browsing otherwise. */
    browse(request: FoodQuery, cursor: string | null, signal?: AbortSignal) {
      const { q } = request;
      return q ? foods.search({ ...request, q, cursor }, signal) : foods.list({ ...request, cursor }, signal);
    },
    /** Real catalogue records, never a hard-coded list. */
    featuredNigerian: (signal?: AbortSignal) =>
      foods.list({ cuisine: 'Nigerian', food_type: 'prepared_food', has_nutrition: true, limit: 10, for_me: true }, signal),
    byIds: (ids: string[], signal?: AbortSignal) => foods.list({ ids, limit: ids.length }, signal),
    /** A short list for pickers. */
    quickSearch: (term: string, signal?: AbortSignal) => foods.list({ q: term, limit: 15 }, signal),
    commonIn: (country: string, signal?: AbortSignal) => foods.list({ country, limit: 30 }, signal),
    popular: (signal?: AbortSignal) => foods.popular(signal),
    categories: (signal?: AbortSignal) => foods.categories(signal),
    category: (slug: string, signal?: AbortSignal) => foods.category(slug, signal),
    recentSearches: (signal?: AbortSignal) => foods.recentSearches(signal),
    clearRecentSearches: () => foods.clearRecentSearches(),
    detail: (id: string, signal?: AbortSignal) => foods.detail(id, signal),
    servings: (id: string, signal?: AbortSignal) => foods.servings(id, signal),
    favourites: (page: { limit: number; cursor: string | null }, signal?: AbortSignal) => foods.favourites(page, signal),
    setFavourite: (id: string, favourite: boolean) => foods.setFavourite(id, favourite),
    recentlyViewed: () => viewed.read(),
    async recordViewed(food: { id: string; name: string }): Promise<RecentlyViewedFood[]> {
      const next = addViewed(await viewed.read(), food);
      await viewed.write(next);
      return next;
    },
  };
}
