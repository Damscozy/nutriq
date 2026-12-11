import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useMemo, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/ui/Chip';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { SearchField } from '@/components/ui/SearchField';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useProfile } from '@/features/profile/hooks';
import { useTheme } from '@/theme';
import type { Food, FoodSort, FoodType } from '@/types/api';
import { FoodRow } from '../components';
import { useClearRecentFoodSearches, useFoodCatalogue, useFoodCategories, usePopularCatalogueFoods, useRecentFoodSearches } from '../hooks';
import { allergenLabel, catalogueAllergen } from '../services/portion';

const SORTS: { value: FoodSort; label: string }[] = [
  { value: 'name', label: 'A–Z' },
  { value: 'popular', label: 'Popular' },
  { value: 'protein_desc', label: 'Most protein' },
  { value: 'energy_asc', label: 'Fewest kcal' },
];

const DIETS = ['vegan', 'vegetarian', 'pescatarian'];

/** Food discovery: search (with Nigerian spellings), categories, filters, recent searches and popular foods. */
export function FoodsScreen() {
  const { colors, spacing } = useTheme();
  const params = useLocalSearchParams<{ category?: string }>();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const [category, setCategory] = useState<string | undefined>(params.category);
  const [foodType, setFoodType] = useState<FoodType | undefined>();
  const [diet, setDiet] = useState<string | undefined>();
  const [sort, setSort] = useState<FoodSort | undefined>();
  const [hideAllergens, setHideAllergens] = useState(true);
  const [showFilters, setShowFilters] = useState(false);

  const profile = useProfile();
  const myAllergens = useMemo(
    () => (profile.data?.allergies ?? []).filter((a) => a.allergen !== 'custom').map((a) => catalogueAllergen(a.allergen)),
    [profile.data?.allergies],
  );
  const searching = deferred.trim().length >= 2;
  const catalogue = useFoodCatalogue({
    q: deferred,
    category,
    food_type: foodType,
    diet,
    sort: searching && !sort ? undefined : sort,
    exclude_allergens: hideAllergens ? myAllergens : undefined,
  });
  const categories = useFoodCategories();
  const recent = useRecentFoodSearches();
  const clearRecent = useClearRecentFoodSearches();
  const popular = usePopularCatalogueFoods();
  const items: Food[] = useMemo(() => catalogue.data?.pages.flatMap((p) => p.items) ?? [], [catalogue.data]);
  const total = catalogue.data?.pages[0]?.total;
  const browsing = !searching && !category && !foodType && !diet;
  const open = (f: Food) => router.push({ pathname: '/foods/[id]', params: { id: f.id } });

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <Text variant="h1" accessibilityRole="header">
        Foods
      </Text>
      <SearchField label="Search foods" placeholder="Search e.g. jollof, moin moin, egusi" value={query} onChangeText={setQuery} autoCapitalize="none" />
      {categories.data ? (
        <FlatList
          horizontal
          data={categories.data.filter((c) => c.count > 0)}
          keyExtractor={(c) => c.slug}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.xs }}
          renderItem={({ item }) => (
            <Chip label={`${item.name} (${item.count})`} selected={category === item.slug} onPress={() => setCategory(category === item.slug ? undefined : item.slug)} />
          )}
        />
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => setShowFilters((v) => !v)} style={{ alignSelf: 'flex-start' }}>
        <Text tone="primary" variant="label">
          {showFilters ? 'Hide filters' : 'Filters and sorting'}
        </Text>
      </Pressable>
      {showFilters ? (
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            <Chip label="Dishes" selected={foodType === 'prepared_meal'} onPress={() => setFoodType(foodType === 'prepared_meal' ? undefined : 'prepared_meal')} />
            <Chip label="Ingredients" selected={foodType === 'ingredient'} onPress={() => setFoodType(foodType === 'ingredient' ? undefined : 'ingredient')} />
            {DIETS.map((d) => (
              <Chip key={d} label={d.charAt(0).toUpperCase() + d.slice(1)} selected={diet === d} onPress={() => setDiet(diet === d ? undefined : d)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {SORTS.map((s) => (
              <Chip key={s.value} label={s.label} selected={sort === s.value} onPress={() => setSort(sort === s.value ? undefined : s.value)} />
            ))}
          </View>
          {myAllergens.length > 0 ? (
            <Chip
              label={`Hide foods with my allergens (${myAllergens.map(allergenLabel).join(', ')})`}
              selected={hideAllergens}
              onPress={() => setHideAllergens((v) => !v)}
            />
          ) : null}
        </View>
      ) : null}
      {browsing && recent.data && recent.data.length > 0 ? (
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
      {browsing && popular.data && popular.data.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          <Text variant="label">Popular with NutriQ users</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {popular.data.slice(0, 8).map((f) => (
              <Chip key={f.id} label={f.name} onPress={() => open(f)} />
            ))}
          </View>
        </View>
      ) : null}
      {hideAllergens && myAllergens.length > 0 ? (
        <Text variant="caption" tone="secondary">
          Foods listing your allergens are hidden. Always check ingredients yourself.
        </Text>
      ) : null}
      {total !== undefined && !catalogue.isPending ? (
        <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
          {total} {total === 1 ? 'food' : 'foods'}
          {searching ? ` for “${deferred.trim()}”` : ''}
        </Text>
      ) : null}
    </View>
  );

  let empty: ReactElement | undefined;
  if (catalogue.isPending) {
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
        message={searching ? `Nothing matches “${deferred.trim()}”. Try another spelling or fewer filters.` : 'No foods match these filters.'}
      />
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <OfflineBanner />
      <FlatList
        data={items}
        keyExtractor={(f) => f.id}
        renderItem={({ item }) => <FoodRow food={item} onPress={() => open(item)} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={catalogue.isFetchingNextPage ? <ActivityIndicator style={{ margin: spacing.lg }} /> : undefined}
        onEndReached={() => {
          if (catalogue.hasNextPage && !catalogue.isFetchingNextPage) void catalogue.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.xl }}
        initialNumToRender={12}
        windowSize={7}
      />
    </SafeAreaView>
  );
}
