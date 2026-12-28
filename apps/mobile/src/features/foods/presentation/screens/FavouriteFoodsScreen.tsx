import { Stack } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/ui/States';
import { useTheme } from '@/theme';

import { FoodList } from '../components';
import { useFavouriteFoodsViewModel } from '../viewmodels/useFavouriteFoodsViewModel';

/** The user's favourite foods, newest first. Favourites are stored on the server and private to the user. */
export function FavouriteFoodsScreen() {
  const { colors } = useTheme();
  const { state, actions } = useFavouriteFoodsViewModel();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: true, title: 'Favourite foods', headerBackTitle: 'Foods' }} />
      <FoodList
        foods={state.foods}
        onOpen={actions.openFood}
        errorTitle="Couldn't load favourites"
        empty={
          <EmptyState sticker="heart" title="No favourites yet" message="Tap the heart on any food to keep it here." actionLabel="Browse foods" onAction={actions.browse} />
        }
      />
    </SafeAreaView>
  );
}
