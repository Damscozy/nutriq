import { useDeferredValue, useState } from 'react';

import { errorMessage } from '@/core/domain/errors';
import { MIN_SEARCH_LENGTH } from '@/features/foods/domain/usecases/foods';

import type { FoodRef } from '../../domain/usecases/profile';
import { useFoodSearch, usePopularFoods } from '../queries';

const MAX_OPTIONS = 12;

/** Popular local foods until the person types, then matches. Foods in `hidden` are left out. */
export function useFoodPickerViewModel(country: string, hidden: FoodRef[]) {
  const [query, setQuery] = useState('');
  const term = useDeferredValue(query).trim();
  const searching = term.length >= MIN_SEARCH_LENGTH;
  const search = useFoodSearch(term);
  const popular = usePopularFoods(country);
  const source = searching ? search : popular;
  const hiddenIds = new Set(hidden.map((f) => f.id));
  const options: FoodRef[] = (source.data?.items ?? [])
    .filter((f) => !hiddenIds.has(f.id))
    .slice(0, MAX_OPTIONS)
    .map((f) => ({ id: f.id, name: f.name }));
  return {
    state: {
      query,
      options,
      loading: source.isFetching && !source.data,
      error: source.isError ? errorMessage(source.error) : null,
      /** The search that found nothing. */
      noMatchFor: searching && search.data && options.length === 0 ? term : null,
    },
    actions: { setQuery },
  };
}
