import type { FavouriteFoodPage, Food, FoodCategory, FoodCategoryDetail, FoodDetail, FoodServings, Paginated, PopularFood, RecentFoodSearch } from '@/types/api';

import type { FoodQuery, RecentlyViewedFood } from '../models/food';

export interface FoodRepository {
  list(query: FoodQuery, signal?: AbortSignal): Promise<Paginated<Food>>;
  /** Ranked search; the first page is saved to the person's recent searches. */
  search(query: FoodQuery & { q: string }, signal?: AbortSignal): Promise<Paginated<Food>>;
  recentSearches(signal?: AbortSignal): Promise<RecentFoodSearch[]>;
  clearRecentSearches(): Promise<void>;
  popular(signal?: AbortSignal): Promise<PopularFood[]>;
  categories(signal?: AbortSignal): Promise<FoodCategory[]>;
  category(slug: string, signal?: AbortSignal): Promise<FoodCategoryDetail>;
  detail(id: string, signal?: AbortSignal): Promise<FoodDetail>;
  servings(id: string, signal?: AbortSignal): Promise<FoodServings>;
  favourites(page: { limit: number; cursor: string | null }, signal?: AbortSignal): Promise<FavouriteFoodPage>;
  setFavourite(id: string, favourite: boolean): Promise<void>;
}

/** Foods opened on this phone. Never sent to the server. */
export interface RecentlyViewedRepository {
  read(): Promise<RecentlyViewedFood[]>;
  write(list: RecentlyViewedFood[]): Promise<void>;
}
