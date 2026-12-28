import { ActivityIndicator, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { SearchField } from '@/components/ui/SearchField';
import { Text } from '@/components/ui/Text';
import { Wrap } from '@/components/ui/Wrap';
import { useTheme } from '@/theme';

import type { FoodRef } from '../../domain/usecases/profile';
import { useFoodPickerViewModel } from '../viewmodels/useFoodPickerViewModel';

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
  const { state, actions } = useFoodPickerViewModel(country, [...selected, ...exclude]);

  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="bodyStrong">{label}</Text>
      {selected.length > 0 ? (
        <Wrap>
          {selected.map((f) => (
            <Chip key={f.id} label={f.name} onRemove={() => onChange(selected.filter((x) => x.id !== f.id))} />
          ))}
        </Wrap>
      ) : null}
      <SearchField label={`Search foods for ${label}`} placeholder="Search e.g. jollof, yam, eggs" value={state.query} onChangeText={actions.setQuery} />
      {state.loading ? <ActivityIndicator /> : null}
      {state.error ? (
        <Text variant="caption" tone="error">
          {state.error}
        </Text>
      ) : null}
      {state.noMatchFor ? (
        <Text variant="caption" tone="secondary">
          No foods match “{state.noMatchFor}”. You can add it as an excluded ingredient instead.
        </Text>
      ) : null}
      <Wrap>
        {state.options.map((f) => (
          <Chip key={f.id} label={`+ ${f.name}`} onPress={() => onChange([...selected, f])} />
        ))}
      </Wrap>
    </View>
  );
}
