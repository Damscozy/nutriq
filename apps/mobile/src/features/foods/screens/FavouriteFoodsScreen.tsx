import { router, Stack } from 'expo-router';
import { useMemo, type ReactElement } from 'react';
import { ActivityIndicator, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HeaderGlow } from '@/components/ui/Decor';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { useTheme } from '@/theme';
import { contentFrame } from '@/utils/responsive';
import { FoodCard } from '../components';
import { useFavouriteFoods } from '../hooks';

/** The user's favourite foods, newest first. Favourites are stored on the server and private to the user. */
export function FavouriteFoodsScreen() {
  const { colors, spacing } = useTheme();
  const favs = useFavouriteFoods();
  const items = useMemo(() => favs.data?.pages.flatMap((p) => p.items) ?? [], [favs.data]);
  let empty: ReactElement | undefined;
  if (favs.isPending) empty = <CardSkeleton />;
  else if (favs.isError) empty = <ErrorState error={favs.error} onRetry={() => void favs.refetch()} title="Couldn't load favourites" />;
  else if (items.length === 0)
    empty = (
      <EmptyState
        emoji="♡"
        title="No favourites yet"
        message="Tap the heart on any food to keep it here."
        actionLabel="Browse foods"
        onAction={() => router.push('/foods/search')}
      />
    );
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <HeaderGlow variant="soft" height={320} />
      <Stack.Screen options={{ headerShown: true, title: 'Favourite foods', headerBackTitle: 'Foods' }} />
      <FlatList
        data={items}
        keyExtractor={(f) => f.id}
        renderItem={({ item }) => <FoodCard food={item} onPress={() => router.push({ pathname: '/foods/[id]', params: { id: item.id } })} />}
        ListEmptyComponent={empty}
        ListFooterComponent={favs.isFetchingNextPage ? <ActivityIndicator style={{ margin: spacing.lg }} /> : undefined}
        onEndReached={() => {
          if (favs.hasNextPage && !favs.isFetchingNextPage) void favs.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        contentContainerStyle={[contentFrame, { padding: spacing.xl }]}
      />
    </SafeAreaView>
  );
}
