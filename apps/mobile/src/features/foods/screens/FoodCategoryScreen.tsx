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
import { activeFilterCount, EMPTY_FILTERS, FoodCard, FoodFilterSheet, filtersToQuery, type FoodFilters } from '../components';
import { useFoodCatalogue, useFoodCategory, useMyCatalogueAllergens } from '../hooks';

/** One category: its path, subcategories and foods (including those in subcategories), with filters. */
export function FoodCategoryScreen() {
  const { colors, spacing } = useTheme();
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const category = useFoodCategory(slug);
  const [sub, setSub] = useState<string | undefined>();
  const [filters, setFilters] = useState<FoodFilters>(EMPTY_FILTERS);
  const [sheet, setSheet] = useState(false);
  const myAllergens = useMyCatalogueAllergens();
  const catalogue = useFoodCatalogue({ category: sub ?? slug, ...filtersToQuery(filters, myAllergens) }, { enabled: !!slug });
  const items: Food[] = useMemo(() => catalogue.data?.pages.flatMap((p) => p.items) ?? [], [catalogue.data]);
  const total = catalogue.data?.pages[0]?.total;
  const count = activeFilterCount(filters);
  const c = category.data;

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      {category.isError ? <ErrorState error={category.error} onRetry={() => void category.refetch()} title="Couldn't load this category" /> : null}
      {c && c.path.length > 1 ? (
        <Text variant="caption" tone="secondary">
          {c.path.map((p) => p.name).join(' › ')}
        </Text>
      ) : null}
      {c?.description ? <Text tone="secondary">{c.description}</Text> : null}
      {c && c.subcategories.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }} accessibilityRole="radiogroup">
          <Chip label={`All (${c.count})`} selected={!sub} onPress={() => setSub(undefined)} />
          {c.subcategories
            .filter((s) => s.count > 0)
            .map((s) => (
              <Chip key={s.slug} label={`${s.name} (${s.count})`} selected={sub === s.slug} onPress={() => setSub(sub === s.slug ? undefined : s.slug)} />
            ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" onPress={() => setSheet(true)} hitSlop={8}>
          <Text tone="primary" variant="label">
            {count > 0 ? `Filters and sorting (${count})` : 'Filters and sorting'}
          </Text>
        </Pressable>
        {total !== undefined && !catalogue.isPending ? (
          <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
            {total} {total === 1 ? 'food' : 'foods'}
          </Text>
        ) : null}
      </View>
    </View>
  );

  let empty: ReactElement | undefined;
  if (category.isError) {
    empty = undefined;
  } else if (catalogue.isPending || category.isPending) {
    empty = <CardSkeleton />;
  } else if (catalogue.isError && items.length === 0) {
    empty = <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} title="Couldn't load foods" />;
  } else if (items.length === 0) {
    empty = <EmptyState emoji="🍽️" title="No foods here yet" message="No foods match these filters." />;
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <HeaderGlow variant="soft" height={320} />
      <Stack.Screen options={{ headerShown: true, title: c?.name ?? 'Category', headerBackTitle: 'Foods' }} />
      <OfflineBanner />
      <FlatList
        data={items}
        keyExtractor={(f) => f.id}
        renderItem={({ item }) => <FoodCard food={item} onPress={() => router.push({ pathname: '/foods/[id]', params: { id: item.id } })} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={catalogue.isFetchingNextPage ? <ActivityIndicator style={{ margin: spacing.lg }} /> : undefined}
        onEndReached={() => {
          if (catalogue.hasNextPage && !catalogue.isFetchingNextPage) void catalogue.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        contentContainerStyle={[contentFrame, { padding: spacing.xl }]}
      />
      <FoodFilterSheet visible={sheet} value={filters} onChange={setFilters} onClose={() => setSheet(false)} myAllergens={myAllergens} />
    </SafeAreaView>
  );
}
