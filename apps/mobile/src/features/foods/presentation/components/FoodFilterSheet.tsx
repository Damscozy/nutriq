import { View } from 'react-native';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { TextButton } from '@/components/ui/TextButton';
import { Wrap } from '@/components/ui/Wrap';
import { useTheme } from '@/theme';
import type { FoodSort, FoodType } from '@/types/api';
import { clearFilters, toggleFilter, type FoodFilters } from '../../domain/usecases/filters';
import { allergenLabel, FOOD_TYPE_LABELS } from '../../domain/usecases/portion';

const SORTS: { value: FoodSort; label: string }[] = [
  { value: 'name', label: 'A–Z' },
  { value: 'popular', label: 'Popular' },
  { value: 'newest', label: 'Recently added' },
  { value: 'protein_desc', label: 'Most protein' },
  { value: 'energy_asc', label: 'Fewest kcal' },
];
const TYPES: FoodType[] = ['prepared_food', 'ingredient', 'recipe', 'beverage'];
const METHODS = ['boiled', 'fried', 'grilled', 'roasted', 'baked', 'stewed', 'steamed', 'smoked', 'raw'];
const ATTRIBUTES: { code: string; label: string }[] = [
  { code: 'vegan', label: 'Vegan' },
  { code: 'vegetarian', label: 'Vegetarian' },
  { code: 'pescatarian', label: 'Pescatarian' },
  { code: 'halal', label: 'Halal' },
  { code: 'gluten_free', label: 'Gluten-free' },
  { code: 'dairy_free', label: 'Dairy-free' },
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

/** Bottom sheet with filters and sorting. Changes apply immediately; "Clear" resets narrowing filters. */
export function FoodFilterSheet({
  visible,
  value,
  onChange,
  onClose,
  myAllergens,
}: {
  visible: boolean;
  value: FoodFilters;
  onChange: (next: FoodFilters) => void;
  onClose: () => void;
  myAllergens: string[];
}) {
  const { spacing } = useTheme();
  const toggle = <K extends keyof FoodFilters>(key: K, v: FoodFilters[K]) => onChange(toggleFilter(value, key, v));
  const section = (title: string, children: React.ReactNode) => (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label">{title}</Text>
      <Wrap>{children}</Wrap>
    </View>
  );
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Filters and sorting"
      action={
        <TextButton title="Clear" onPress={() => onChange(clearFilters(value))} />
      }
      stands={<Sticker name="search" size={84} />}
      footer={<Button title="Show results" onPress={onClose} />}>
      {section(
        'Type',
        TYPES.map((t) => <Chip key={t} label={FOOD_TYPE_LABELS[t]} selected={value.foodType === t} onPress={() => toggle('foodType', t)} />),
      )}
      {section(
        'Suitable for',
        ATTRIBUTES.map((a) => <Chip key={a.code} label={a.label} selected={value.attribute === a.code} onPress={() => toggle('attribute', a.code)} />),
      )}
      {section(
        'Preparation',
        METHODS.map((m) => <Chip key={m} label={cap(m)} selected={value.preparationMethod === m} onPress={() => toggle('preparationMethod', m)} />),
      )}
      {section('Nutrition (per 100 g)', [
        <Chip key="hp" label="15 g+ protein" selected={value.nutrition === 'high_protein'} onPress={() => toggle('nutrition', 'high_protein')} />,
        <Chip key="le" label="150 kcal or less" selected={value.nutrition === 'lower_energy'} onPress={() => toggle('nutrition', 'lower_energy')} />,
      ])}
      {section(
        'Sort by',
        SORTS.map((s) => <Chip key={s.value} label={s.label} selected={value.sort === s.value} onPress={() => toggle('sort', s.value)} />),
      )}
      {myAllergens.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          <Chip
            label={`Hide foods with my allergens (${myAllergens.map(allergenLabel).join(', ')})`}
            selected={value.hideMyAllergens}
            onPress={() => onChange({ ...value, hideMyAllergens: !value.hideMyAllergens })}
          />
          <Text variant="caption" tone="secondary">
            Includes allergens in linked ingredients and foods that may contain them. Always check ingredients yourself.
          </Text>
        </View>
      ) : null}
    </BottomSheet>
  );
}
