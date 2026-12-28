import { useState } from 'react';

import { activeFilterCount, EMPTY_FILTERS, filtersToQuery, type FoodFilters } from '../../domain/usecases/filters';
import { useMyCatalogueAllergens } from '../queries';

/** The filter sheet's state, and the query it stands for. */
export function useFoodFilters() {
  const [filters, setFilters] = useState<FoodFilters>(EMPTY_FILTERS);
  const [open, setOpen] = useState(false);
  const myAllergens = useMyCatalogueAllergens();
  const count = activeFilterCount(filters);
  return {
    query: filtersToQuery(filters, myAllergens),
    count,
    label: count > 0 ? `Filters and sorting (${count})` : 'Filters and sorting',
    hidingAllergens: filters.hideMyAllergens && myAllergens.length > 0,
    show: () => setOpen(true),
    /** Spread onto `FoodFilterSheet`. */
    sheet: { visible: open, value: filters, onChange: setFilters, onClose: () => setOpen(false), myAllergens },
  };
}
