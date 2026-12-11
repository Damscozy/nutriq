import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { FoodSort, FoodType } from '@/types/api';
import type { FoodQuery } from '@/services/api/endpoints';
import { allergenLabel, FOOD_TYPE_LABELS } from '../services/portion';

export interface FoodFilters {
  foodType?: FoodType;
  preparationMethod?: string;
  attribute?: string;
  nutrition?: 'high_protein' | 'lower_energy';
  sort?: FoodSort;
  hideMyAllergens: boolean;
}

export const EMPTY_FILTERS: FoodFilters = { hideMyAllergens: true };

export const SORTS: { value: FoodSort; label: string }[] = [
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

/** Count of filters that narrow results (sort and the allergen default are not counted). */
export function activeFilterCount(f: FoodFilters): number {
  return [f.foodType, f.preparationMethod, f.attribute, f.nutrition].filter(Boolean).length;
}

/** Turns sheet state into API query parameters. */
export function filtersToQuery(f: FoodFilters, myAllergens: string[]): Partial<FoodQuery> {
  return {
    food_type: f.foodType,
    preparation_method: f.preparationMethod,
    attribute: f.attribute,
    min_protein: f.nutrition === 'high_protein' ? 15 : undefined,
    max_kcal: f.nutrition === 'lower_energy' ? 150 : undefined,
    sort: f.sort,
    exclude_allergens: f.hideMyAllergens && myAllergens.length > 0 ? myAllergens : undefined,
  };
}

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
  const { colors, spacing, radii } = useTheme();
  const toggle = <K extends keyof FoodFilters>(key: K, v: FoodFilters[K]) => onChange({ ...value, [key]: value[key] === v ? undefined : v });
  const section = (title: string, children: React.ReactNode) => (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label">{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>{children}</View>
    </View>
  );
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close filters" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.background, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, maxHeight: '85%' }}>
        <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }} accessibilityViewIsModal>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="h2" accessibilityRole="header">
              Filters and sorting
            </Text>
            <Pressable accessibilityRole="button" onPress={() => onChange({ ...EMPTY_FILTERS, sort: value.sort, hideMyAllergens: value.hideMyAllergens })}>
              <Text tone="primary" variant="label">
                Clear
              </Text>
            </Pressable>
          </View>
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
          <Button title="Show results" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
