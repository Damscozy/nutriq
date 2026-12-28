import { openFood, openFoodSearch } from '../navigation';
import { useFavouriteFoods } from '../queries';
import { usePagedFoods } from './usePagedFoods';

export function useFavouriteFoodsViewModel() {
  const foods = usePagedFoods(useFavouriteFoods());
  return { state: { foods }, actions: { openFood, browse: () => openFoodSearch() } };
}
