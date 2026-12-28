import { SearchField } from '@/components/ui/SearchField';

import { useDebouncedText } from '../viewmodels/useDebouncedText';

/** Search input that reports its value after the person pauses typing, so the API is not called on every keystroke. */
export function FoodSearchBar({ value, onDebouncedChange, autoFocus }: { value: string; onDebouncedChange: (q: string) => void; autoFocus?: boolean }) {
  const { text, setText, submit } = useDebouncedText(value, onDebouncedChange);
  return (
    <SearchField
      label="Search foods"
      placeholder="Search e.g. jollof, moin moin, efo riro"
      value={text}
      onChangeText={setText}
      onSubmitEditing={submit}
      autoCapitalize="none"
      autoFocus={autoFocus}
    />
  );
}
