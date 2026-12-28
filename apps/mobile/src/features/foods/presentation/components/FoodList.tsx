import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList } from 'react-native';

import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { useTheme } from '@/theme';
import { contentFrame } from '@/utils/responsive';

import type { PagedFoods } from '../viewmodels/usePagedFoods';
import { FoodCard } from './FoodCard';

/** An endless list of foods with its loading, error and empty states. `hidden` shows the header alone. */
export function FoodList({
  foods,
  onOpen,
  header,
  empty,
  errorTitle,
  hidden,
}: {
  foods: PagedFoods;
  onOpen: (id: string) => void;
  header?: ReactElement;
  empty: ReactElement;
  errorTitle: string;
  hidden?: boolean;
}) {
  const { spacing } = useTheme();
  let placeholder: ReactElement | undefined;
  if (hidden) placeholder = undefined;
  else if (foods.loading) placeholder = <CardSkeleton />;
  else if (foods.error) placeholder = <ErrorState error={foods.error} onRetry={foods.retry} title={errorTitle} />;
  else placeholder = empty;
  return (
    <FlatList
      data={hidden ? [] : foods.items}
      keyExtractor={(f) => f.id}
      renderItem={({ item }) => <FoodCard food={item} onPress={() => onOpen(item.id)} />}
      ListHeaderComponent={header}
      ListEmptyComponent={placeholder}
      ListFooterComponent={foods.loadingMore ? <ActivityIndicator style={{ margin: spacing.lg }} /> : undefined}
      onEndReached={foods.loadMore}
      onEndReachedThreshold={0.4}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[contentFrame, { padding: spacing.xl }]}
      initialNumToRender={12}
      windowSize={7}
    />
  );
}
