import { router, Stack } from 'expo-router';
import { useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/ui/Chip';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useProfile } from '@/features/profile/presentation/queries';
import { MIN_TOUCH, useTheme } from '@/theme';
import { contentFrame } from '@/utils/responsive';
import type { Food } from '@/types/api';
import { FoodCard, FoodCategoryCard } from '../components';
import { useFavouriteFoods, useFeaturedNigerianFoods, useFoodCategories, usePopularCatalogueFoods, useRecentlyViewedFoods } from '../queries';
import { recommendedCategories } from '../../domain/usecases/recommend';

const openFood = (id: string) => router.push({ pathname: '/foods/[id]', params: { id } });
const openCategory = (slug: string) => router.push({ pathname: '/foods/category/[slug]', params: { slug } });

function Section({ title, action, onAction, children, caption }: { title: string; action?: string; onAction?: () => void; caption?: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
        <Text variant="h2" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </Text>
        {action && onAction ? (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
            <Text tone="primary" variant="label">
              {action}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {caption ? (
        <Text variant="caption" tone="secondary">
          {caption}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/**
 * Food discovery: search entry, categories, featured Nigerian dishes, popular foods (real usage only), recently
 * viewed (this device), categories recommended from the user's preferences, and favourites.
 */
export function FoodDiscoveryScreen() {
  const { colors, spacing, radii } = useTheme();
  const categories = useFoodCategories();
  const featured = useFeaturedNigerianFoods();
  const popular = usePopularCatalogueFoods();
  const recent = useRecentlyViewedFoods();
  const favourites = useFavouriteFoods(5);
  const profile = useProfile();
  const topLevel = useMemo(() => (categories.data ?? []).filter((c) => c.parent === null && c.count > 0), [categories.data]);
  const recommended = useMemo(
    () => recommendedCategories(categories.data ?? [], profile.data?.food_categories ?? []),
    [categories.data, profile.data?.food_categories],
  );
  const favItems: Food[] = favourites.data?.pages[0]?.items ?? [];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <OfflineBanner />
      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={[contentFrame, { padding: spacing.xl, gap: spacing.xl }]}>
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text variant="h1" accessibilityRole="header">
              Foods
            </Text>
            <View style={{ flexDirection: 'row' }}>
              <Sticker name="plantain" size={64} tilt={-10} />
              <Sticker name="fish" size={64} tilt={8} />
            </View>
          </View>
          <Pressable
            accessibilityRole="search"
            accessibilityLabel="Search foods"
            testID="discovery-search"
            onPress={() => router.push('/foods/search')}
            style={{ backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.border, borderRadius: radii.pill, paddingHorizontal: spacing.lg, minHeight: MIN_TOUCH + 4, justifyContent: 'center' }}>
            <Text tone="secondary" numberOfLines={2}>⌕  Search foods, e.g. jollof</Text>
          </Pressable>
        </View>

        {favItems.length > 0 ? (
          <Section title="Your favourites" action="See all" onAction={() => router.push('/foods/favourites')}>
            {favItems.map((f) => (
              <FoodCard key={f.id} food={f} onPress={() => openFood(f.id)} />
            ))}
          </Section>
        ) : null}

        {recent.data && recent.data.length > 0 ? (
          <Section title="Recently viewed">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {recent.data.slice(0, 8).map((f) => (
                <Chip key={f.id} label={f.name} onPress={() => openFood(f.id)} />
              ))}
            </View>
          </Section>
        ) : null}

        <Section title="Featured Nigerian dishes" action="Search all" onAction={() => router.push({ pathname: '/foods/search', params: { cuisine: 'Nigerian' } })}>
          {featured.isPending ? (
            <CardSkeleton />
          ) : featured.isError ? (
            <ErrorState error={featured.error} onRetry={() => void featured.refetch()} title="Couldn't load dishes" />
          ) : (
            featured.data.items.slice(0, 6).map((f) => <FoodCard key={f.id} food={f} onPress={() => openFood(f.id)} />)
          )}
        </Section>

        {popular.data && popular.data.length > 0 ? (
          <Section title="Popular with NutriQ users" caption="Based on meals people actually ate or accepted in the last 90 days.">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {popular.data.slice(0, 8).map((f) => (
                <Chip key={f.id} label={f.name} onPress={() => openFood(f.id)} />
              ))}
            </View>
          </Section>
        ) : null}

        {recommended.items.length > 0 ? (
          <Section
            title="Recommended categories"
            caption={recommended.fromPreferences ? 'From the food preferences in your profile.' : 'The largest categories. Add food preferences in your profile for suggestions.'}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {recommended.items.map((c) => (
                <FoodCategoryCard key={c.slug} category={c} onPress={() => openCategory(c.slug)} />
              ))}
            </View>
          </Section>
        ) : null}

        <Section title="All categories">
          {categories.isPending ? (
            <CardSkeleton />
          ) : categories.isError ? (
            <ErrorState error={categories.error} onRetry={() => void categories.refetch()} title="Couldn't load categories" />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {topLevel.map((c) => (
                <FoodCategoryCard key={c.slug} category={c} onPress={() => openCategory(c.slug)} />
              ))}
            </View>
          )}
        </Section>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
