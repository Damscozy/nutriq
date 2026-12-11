import { useEffect, useRef, useState } from 'react';

import { SearchField } from '@/components/ui/SearchField';

export const SEARCH_DEBOUNCE_MS = 300;

/**
 * Search input that reports its value after the user pauses typing, so the API is not called on every keystroke.
 * The text field itself updates immediately.
 */
export function FoodSearchBar({
  value,
  onDebouncedChange,
  autoFocus,
  onFocus,
  placeholder = 'Search e.g. jollof, moin moin, efo riro',
}: {
  value: string;
  onDebouncedChange: (q: string) => void;
  autoFocus?: boolean;
  onFocus?: () => void;
  placeholder?: string;
}) {
  const [text, setText] = useState(value);
  // When the parent changes the value (a suggestion was tapped), show it. Adjusting state during render avoids an extra effect pass.
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setText(value);
  }
  const latest = useRef(onDebouncedChange);
  useEffect(() => {
    latest.current = onDebouncedChange;
  }, [onDebouncedChange]);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => latest.current(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text, value]);
  return (
    <SearchField
      label="Search foods"
      placeholder={placeholder}
      value={text}
      onChangeText={setText}
      onSubmitEditing={() => latest.current(text)}
      autoCapitalize="none"
      autoFocus={autoFocus}
      onFocus={onFocus}
    />
  );
}
