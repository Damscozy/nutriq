import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HeaderGlow } from '@/components/ui/Decor';
import { Chip } from '@/components/ui/Chip';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { contentFrame } from '@/utils/responsive';
import type { Food } from '@/types/api';
import { activeFilterCount, EMPTY_FILTERS, FoodCard, FoodFilterSheet, FoodSearchBar, filtersToQuery, type FoodFilters } from '../components';
import { useClearRecentFoodSearches, useFoodCatalogue, useMyCatalogueAllergens, useRecentFoodSearches } from '../hooks';

const SUGGESTIONS = ['jollof rice', 'efo riro', 'moin moin', 'egusi', 'suya', 'plantain'];

/** Ranked, debounced search with recent-search suggestions, a filter sheet and infinite pagination. */
export function FoodSearchScreen() {
  const { colors, spacing } = useTheme();
  const params = useLocalSearchParams<{ q?: string; cuisine?: string; category?: string }>();
  const [query, setQuery] = useState(params.q ?? '');
  const [filters, setFilters] = useState<FoodFilters>(EMPTY_FILTERS);
  const [sheet, setSheet] = useState(false);
  const myAllergens = useMyCatalogueAllergens();
  const term = query.trim();
  const searching = term.length >= 2;
  const narrowed = activeFilterCount(filters) > 0 || !!params.cuisine || !!params.category;
  const catalogue = useFoodCatalogue(
    { q: term, cuisine: params.cuisine, category: params.category, ...filtersToQuery(filters, myAllergens) },
    { enabled: searching || narrowed },
  );
  const recent = useRecentFoodSearches();
  const clearRecent = useClearRecentFoodSearches();
  const items: Food[] = useMemo(() => catalogue.data?.pages.flatMap((p) => p.items) ?? [], [catalogue.data]);
  const total = catalogue.data?.pages[0]?.total;
  const count = activeFilterCount(filters);
  const showSuggestions = !searching && !narrowed;

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <FoodSearchBar value={query} onDebouncedChange={setQuery} autoFocus={!params.q && !params.cuisine && !params.category} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable accessibilityRole="button" onPress={() => setSheet(true)} hitSlop={8}>
          <Text tone="primary" variant="label">
            {count > 0 ? `Filters and sorting (${count})` : 'Filters and sorting'}
          </Text>
        </Pressable>
        {params.cuisine ? <Chip label={`${params.cuisine} cuisine`} selected onPress={() => router.setParams({ cuisine: undefined })} /> : null}
      </View>
      {showSuggestions ? (
        <View style={{ gap: spacing.sm }}>
          {recent.data && recent.data.length > 0 ? (
            <View style={{ gap: spacing.xs }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="label">Recent searches</Text>
                <Pressable accessibilityRole="button" onPress={() => clearRecent.mutate()} disabled={clearRecent.isPending}>
                  <Text variant="label" tone="primary">
                    Clear
                  </Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {recent.data.map((r) => (
                  <Chip key={r.query} label={r.query} onPress={() => setQuery(r.query)} />
                ))}
              </View>
            </View>
          ) : null}
          <Text variant="label">Try</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {SUGGESTIONS.map((s) => (
              <Chip key={s} label={s} onPress={() => setQuery(s)} />
            ))}
          </View>
        </View>
      ) : null}
      {filters.hideMyAllergens && myAllergens.length > 0 && !showSuggestions ? (
        <Text variant="caption" tone="secondary">
          Foods listing your allergens are hidden. Always check ingredients yourself.
        </Text>
      ) : null}
      {total !== undefined && !catalogue.isPending && !showSuggestions ? (
        <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
          {total} {total === 1 ? 'food' : 'foods'}
          {searching ? ` for “${term}”` : ''}
        </Text>
      ) : null}
    </View>
  );

  let empty: ReactElement | undefined;
  if (showSuggestions) {
    empty = undefined;
  } else if (catalogue.isPending) {
    empty = (
      <View style={{ gap: spacing.md }}>
        <CardSkeleton />
        <CardSkeleton />
      </View>
    );
  } else if (catalogue.isError && items.length === 0) {
    empty = <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} title="Couldn't load foods" />;
  } else if (items.length === 0) {
    empty = (
      <EmptyState
        emoji="🔎"
        title="No foods found"
        message={
          filters.hideMyAllergens && myAllergens.length > 0
            ? `${searching ? `Nothing matches “${term}”` : 'Nothing matches'} once foods with your allergens are hidden. You can show them from Filters and sorting.`
            : searching
              ? `Nothing matches “${term}”. Try another spelling or fewer filters.`
              : 'No foods match these filters.'
        }
      />
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <HeaderGlow variant="soft" height={320} />
      <Stack.Screen options={{ headerShown: true, title: 'Search foods', headerBackTitle: 'Foods' }} />
      <OfflineBanner />
      <FlatList
        data={showSuggestions ? [] : items}
        keyExtractor={(f) => f.id}
        renderItem={({ item }) => <FoodCard food={item} onPress={() => router.push({ pathname: '/foods/[id]', params: { id: item.id } })} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={catalogue.isFetchingNextPage ? <ActivityIndicator style={{ margin: spacing.lg }} /> : undefined}
        onEndReached={() => {
          if (catalogue.hasNextPage && !catalogue.isFetchingNextPage) void catalogue.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[contentFrame, { padding: spacing.xl }]}
        initialNumToRender={12}
        windowSize={7}
      />
      <FoodFilterSheet visible={sheet} value={filters} onChange={setFilters} onClose={() => setSheet(false)} myAllergens={myAllergens} />
    </SafeAreaView>
  );
}
