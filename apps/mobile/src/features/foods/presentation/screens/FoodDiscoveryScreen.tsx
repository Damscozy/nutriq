import { Stack } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/ui/Chip';
import { FieldIcon } from '@/components/ui/FieldIcon';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { Section } from '@/components/ui/Section';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Title } from '@/components/ui/motion';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { Wrap } from '@/components/ui/Wrap';
import { MIN_TOUCH, useTheme } from '@/theme';
import { contentFrame } from '@/utils/responsive';

import { FoodCard, FoodCategoryCard } from '../components';
import { useFoodDiscoveryViewModel } from '../viewmodels/useFoodDiscoveryViewModel';

/**
 * Food discovery: search entry, categories, featured Nigerian dishes, popular foods (real usage only), recently
 * viewed (this device), categories recommended from the user's preferences, and favourites.
 */
export function FoodDiscoveryScreen() {
  const { colors, spacing, radii } = useTheme();
  const { state, actions } = useFoodDiscoveryViewModel();
  const { favourites, recent, popular, recommended, featured, categories } = state;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <OfflineBanner />
      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={[contentFrame, { padding: spacing.xl, gap: spacing.xl }]}>
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Title>Foods</Title>
            <View style={{ flexDirection: 'row' }}>
              <Sticker name="plantain" size={64} tilt={-10} />
              <Sticker name="fish" size={64} tilt={8} />
            </View>
          </View>
          <Pressable
            accessibilityRole="search"
            accessibilityLabel="Search foods"
            testID="discovery-search"
            onPress={actions.openSearch}
            style={{ backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.border, borderRadius: radii.pill, paddingHorizontal: spacing.lg, minHeight: MIN_TOUCH + 4, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <FieldIcon name="search" color={colors.textSecondary} />
            <Text tone="secondary" numberOfLines={2} style={{ flexShrink: 1 }}>Search foods, e.g. jollof</Text>
          </Pressable>
        </View>

        {favourites.length > 0 ? (
          <Section title="Your favourites" action="See all" onAction={actions.openFavourites}>
            {favourites.map((f) => (
              <FoodCard key={f.id} food={f} onPress={() => actions.openFood(f.id)} />
            ))}
          </Section>
        ) : null}

        {recent.length > 0 ? (
          <Section title="Recently viewed">
            <Wrap>
              {recent.map((f) => (
                <Chip key={f.id} label={f.name} onPress={() => actions.openFood(f.id)} />
              ))}
            </Wrap>
          </Section>
        ) : null}

        <Section title="Featured Nigerian dishes" action="Search all" onAction={actions.openNigerian}>
          {featured.loading ? (
            <CardSkeleton />
          ) : featured.error ? (
            <ErrorState error={featured.error} onRetry={actions.retryFeatured} title="Couldn't load dishes" />
          ) : (
            featured.items.map((f) => <FoodCard key={f.id} food={f} onPress={() => actions.openFood(f.id)} />)
          )}
        </Section>

        {popular.length > 0 ? (
          <Section title="Popular with NutriQ users" caption="Based on meals people actually ate or accepted in the last 90 days.">
            <Wrap>
              {popular.map((f) => (
                <Chip key={f.id} label={f.name} onPress={() => actions.openFood(f.id)} />
              ))}
            </Wrap>
          </Section>
        ) : null}

        {recommended.items.length > 0 ? (
          <Section
            title="Recommended categories"
            caption={recommended.fromPreferences ? 'From the food preferences in your profile.' : 'The largest categories. Add food preferences in your profile for suggestions.'}>
            <Wrap gap="sm">
              {recommended.items.map((c) => (
                <FoodCategoryCard key={c.slug} category={c} onPress={() => actions.openCategory(c.slug)} />
              ))}
            </Wrap>
          </Section>
        ) : null}

        <Section title="All categories">
          {categories.loading ? (
            <CardSkeleton />
          ) : categories.error ? (
            <ErrorState error={categories.error} onRetry={actions.retryCategories} title="Couldn't load categories" />
          ) : (
            <Wrap gap="sm">
              {categories.items.map((c) => (
                <FoodCategoryCard key={c.slug} category={c} onPress={() => actions.openCategory(c.slug)} />
              ))}
            </Wrap>
          )}
        </Section>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
