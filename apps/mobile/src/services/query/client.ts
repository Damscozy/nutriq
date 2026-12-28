import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { defaultShouldDehydrateQuery, focusManager, onlineManager, QueryClient, type Query } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { ApiError } from '@/core/domain/errors';
import { AsyncStorage, StorageKeys } from '@/services/storage/async';
import { useNetworkStore } from '@/stores/network-store';
import { onSignOut } from '@/core/domain/sign-out';

const DAY = 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 7 * DAY, // ADR-005: cached data survives a week offline
      networkMode: 'offlineFirst',
      retry: (count, error) => {
        // The API client has already tried twice more after a timeout or a busy server. Trying again on top of that would
        // send nine requests for one, just when the server has the most to do.
        if (error instanceof ApiError && error.code !== 'OFFLINE') return error.status === 500 && count < 1;
        return count < 2;
      },
    },
    mutations: { networkMode: 'online', retry: false },
  },
});

const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: StorageKeys.queryCache,
  throttleTime: 2_000,
});

/**
 * Food lists and searches are not saved to the device. The whole cache is written as one string each time something
 * changes, so a week of searches would make every write slower, and Android can't read back a string over 2 MB.
 */
const isFoodList = ({ queryKey: [root, what] }: Pick<Query, 'queryKey'>) => root === 'foods' && typeof what === 'object';

/** Change `buster` whenever the shape of cached data changes: an app update then starts with an empty cache. */
export const persistOptions = {
  persister: queryPersister,
  maxAge: 7 * DAY,
  buster: 'v2',
  dehydrateOptions: { shouldDehydrateQuery: (query: Query) => defaultShouldDehydrateQuery(query) && !isFoodList(query) },
};

/** Wire TanStack Query and the network store to NetInfo/AppState. Returns an unsubscribe function. */
export function startQueryEnvironment(): () => void {
  const unsubNet = NetInfo.addEventListener((state) => {
    useNetworkStore.getState().setState({ isConnected: state.isConnected, isInternetReachable: state.isInternetReachable });
    onlineManager.setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  });
  const sub = AppState.addEventListener('change', (s) => {
    if (Platform.OS !== 'web') focusManager.setFocused(s === 'active');
  });
  // Never leave one user's cached health data on the device for the next user.
  const unsubSignOut = onSignOut(() => {
    queryClient.clear();
    void AsyncStorage.removeItem(StorageKeys.queryCache);
    void AsyncStorage.removeItem(StorageKeys.recentlyViewedFoods);
  });
  return () => {
    unsubNet();
    sub.remove();
    unsubSignOut();
  };
}

export const queryKeys = {
  me: ['me'] as const,
  profile: ['profile'] as const,
  preferences: ['preferences'] as const,
  targets: ['nutrition', 'targets'] as const,
  onboarding: ['onboarding'] as const,
  foods: (q: object) => ['foods', q] as const,
  foodCategories: ['foods', 'categories'] as const,
  foodRecent: ['foods', 'recent'] as const,
  foodPopular: ['foods', 'popular'] as const,
  food: (id: string) => ['foods', 'detail', id] as const,
  foodServings: (id: string) => ['foods', 'servings', id] as const,
  foodCategory: (slug: string) => ['foods', 'category', slug] as const,
  foodFavourites: ['foods', 'favourites'] as const,
  foodRecentlyViewed: ['foods', 'recently-viewed'] as const,
  assistantStatus: ['assistant', 'status'] as const,
  dashboard: (date: string) => ['dashboard', date] as const,
  plans: (status?: string) => ['mealPlans', 'list', status ?? 'all'] as const,
  plan: (id: string) => ['mealPlans', 'detail', id] as const,
  activePlan: ['mealPlans', 'active'] as const,
  meals: (from: string, to: string) => ['meals', 'range', from, to] as const,
  meal: (id: string) => ['meals', 'detail', id] as const,
  substitutes: (mealId: string, itemId: string) => ['meals', 'substitutes', mealId, itemId] as const,
  favourites: ['meals', 'favourites'] as const,
  schedule: ['schedule'] as const,
  conversations: ['assistant', 'conversations'] as const,
  chatMessages: (id: string) => ['assistant', 'messages', id] as const,
  suggestions: ['assistant', 'suggestions'] as const,
  hydrationDay: (date: string) => ['hydration', 'day', date] as const,
  hydrationHistory: (from: string, to: string) => ['hydration', 'history', from, to] as const,
  hydrationRecommendation: ['hydration', 'recommendation'] as const,
  progressSummary: (period: string, end: string) => ['progress', 'summary', period, end] as const,
  weights: (from: string, to: string) => ['progress', 'weights', from, to] as const,
  reminders: ['reminders', 'settings'] as const,
  subscriptionStatus: ['subscriptions', 'status'] as const,
  subscriptionOfferings: ['subscriptions', 'offerings'] as const,
  subscriptionHistory: ['subscriptions', 'history'] as const,
  storePackages: (platform: string) => ['subscriptions', 'store-packages', platform] as const,
  trialEligibility: (ids: string) => ['subscriptions', 'trial-eligibility', ids] as const,
  regions: ['regions'] as const,
  flags: ['flags'] as const,
  analyticsConsent: ['analytics', 'consent'] as const,
  messagePreferences: ['messages', 'preferences'] as const,
  feedback: ['feedback'] as const,
  recommendations: (slot: string) => ['recommendations', 'foods', slot] as const,
  inferredPreferences: ['recommendations', 'preferences'] as const,
  household: ['household'] as const,
  householdInvites: ['household', 'invites'] as const,
  householdFoodCheck: (foodId: string) => ['household', 'check', foodId] as const,
};
