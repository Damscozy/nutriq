import { Stack } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/ui/Chip';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { EmptyState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { TextButton } from '@/components/ui/TextButton';
import { Wrap } from '@/components/ui/Wrap';
import { useTheme } from '@/theme';

import { FoodCount, FoodFilterSheet, FoodList, FoodSearchBar } from '../components';
import { useFoodSearchViewModel } from '../viewmodels/useFoodSearchViewModel';

const SUGGESTIONS = ['jollof rice', 'efo riro', 'moin moin', 'egusi', 'suya', 'plantain'];

/** Ranked, debounced search with recent-search suggestions, a filter sheet and infinite pagination. */
export function FoodSearchScreen() {
  const { colors, spacing } = useTheme();
  const { state, actions } = useFoodSearchViewModel();

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <FoodSearchBar value={state.query} onDebouncedChange={actions.search} autoFocus={state.autoFocus} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <TextButton title={state.filters.label} onPress={state.filters.show} />
        {state.cuisine ? <Chip label={`${state.cuisine} cuisine`} selected onPress={actions.clearCuisine} /> : null}
      </View>
      {state.suggesting ? (
        <View style={{ gap: spacing.sm }}>
          {state.recentSearches.length > 0 ? (
            <View style={{ gap: spacing.xs }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="label">Recent searches</Text>
                <TextButton title="Clear" onPress={actions.clearRecent} disabled={state.clearingRecent} />
              </View>
              <Wrap>
                {state.recentSearches.map((q) => (
                  <Chip key={q} label={q} onPress={() => actions.search(q)} />
                ))}
              </Wrap>
            </View>
          ) : null}
          <Text variant="label">Try</Text>
          <Wrap>
            {SUGGESTIONS.map((s) => (
              <Chip key={s} label={s} onPress={() => actions.search(s)} />
            ))}
          </Wrap>
        </View>
      ) : (
        <>
          {state.filters.hidingAllergens ? (
            <Text variant="caption" tone="secondary">
              Foods listing your allergens are hidden. Always check ingredients yourself.
            </Text>
          ) : null}
          <FoodCount total={state.foods.total} suffix={state.resultsFor} />
        </>
      )}
    </View>
  );

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: true, title: 'Search foods', headerBackTitle: 'Foods' }} />
      <OfflineBanner />
      <FoodList
        foods={state.foods}
        onOpen={actions.openFood}
        header={header}
        hidden={state.suggesting}
        errorTitle="Couldn't load foods"
        empty={<EmptyState sticker="search" title="No foods found" message={state.emptyMessage} />}
      />
      <FoodFilterSheet {...state.filters.sheet} />
    </SafeAreaView>
  );
}
