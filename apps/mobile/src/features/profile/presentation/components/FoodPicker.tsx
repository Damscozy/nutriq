import { useDeferredValue, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { SearchField } from '@/components/ui/SearchField';
import { Text } from '@/components/ui/Text';
import { errorMessage } from '@/core/domain/errors';
import { useTheme } from '@/theme';
import type { Food } from '@/types/api';
import { useFoodSearch, usePopularFoods } from '../queries';

export interface FoodRef {
  id: string;
  name: string;
}

/** Search the catalogue and pick individual foods. Selected foods show as removable chips. */
export function FoodPicker({
  label,
  selected,
  onChange,
  country,
  exclude = [],
}: {
  label: string;
  selected: FoodRef[];
  onChange: (next: FoodRef[]) => void;
  country: string;
  exclude?: FoodRef[];
}) {
  const { spacing } = useTheme();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const search = useFoodSearch(deferred);
  const popular = usePopularFoods(country);
  const source = deferred.trim().length >= 2 ? search : popular;
  const excludeIds = new Set([...selected, ...exclude].map((f) => f.id));
  const options = (source.data?.items ?? []).filter((f: Food) => !excludeIds.has(f.id)).slice(0, 12);

  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="bodyStrong">{label}</Text>
      {selected.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {selected.map((f) => (
            <Chip key={f.id} label={f.name} onRemove={() => onChange(selected.filter((x) => x.id !== f.id))} />
          ))}
        </View>
      ) : null}
      <SearchField label={`Search foods for ${label}`} placeholder="Search e.g. jollof, yam, eggs" value={query} onChangeText={setQuery} />
      {source.isFetching && !source.data ? <ActivityIndicator /> : null}
      {source.isError ? (
        <Text variant="caption" tone="error">
          {errorMessage(source.error)}
        </Text>
      ) : null}
      {deferred.trim().length >= 2 && search.data && options.length === 0 ? (
        <Text variant="caption" tone="secondary">
          No foods match “{deferred.trim()}”. You can add it as an excluded ingredient instead.
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {options.map((f) => (
          <Chip key={f.id} label={`+ ${f.name}`} onPress={() => onChange([...selected, { id: f.id, name: f.name }])} />
        ))}
      </View>
    </View>
  );
}
