import { Stack } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/ui/Chip';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { TextButton } from '@/components/ui/TextButton';
import { Wrap } from '@/components/ui/Wrap';
import { useTheme } from '@/theme';

import { FoodCount, FoodFilterSheet, FoodList } from '../components';
import { useFoodCategoryViewModel } from '../viewmodels/useFoodCategoryViewModel';

/** One category: its path, subcategories and foods (including those in subcategories), with filters. */
export function FoodCategoryScreen() {
  const { colors, spacing } = useTheme();
  const { state, actions } = useFoodCategoryViewModel();

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      {state.error ? <ErrorState error={state.error} onRetry={actions.retry} title="Couldn't load this category" /> : null}
      {state.path ? (
        <Text variant="caption" tone="secondary">
          {state.path}
        </Text>
      ) : null}
      {state.description ? <Text tone="secondary">{state.description}</Text> : null}
      {state.hasSubcategories ? (
        <Wrap accessibilityRole="radiogroup">
          <Chip label={`All (${state.count})`} selected={!state.selected} onPress={actions.showAll} />
          {state.subcategories.map((s) => (
            <Chip key={s.slug} label={`${s.name} (${s.count})`} selected={state.selected === s.slug} onPress={() => actions.toggleSubcategory(s.slug)} />
          ))}
        </Wrap>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <TextButton title={state.filters.label} onPress={state.filters.show} />
        <FoodCount total={state.foods.total} />
      </View>
    </View>
  );

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: true, title: state.name, headerBackTitle: 'Foods' }} />
      <OfflineBanner />
      <FoodList
        foods={state.foods}
        onOpen={actions.openFood}
        header={header}
        hidden={!!state.error}
        errorTitle="Couldn't load foods"
        empty={<EmptyState sticker="plate" title="No foods here yet" message="No foods match these filters." />}
      />
      <FoodFilterSheet {...state.filters.sheet} />
    </SafeAreaView>
  );
}
