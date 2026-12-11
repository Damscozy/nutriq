import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { TextField, type TextFieldProps } from '@/components/ui/TextField';
import type { Option } from '@/constants/profile-options';
import { useTheme } from '@/theme';

export function FieldGroup({ title, hint, error, children }: { title: string; hint?: string; error?: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }} accessibilityLabel={title}>
      <View style={{ gap: 2 }}>
        <Text variant="bodyStrong">{title}</Text>
        {hint ? (
          <Text variant="caption" tone="secondary">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
      <ErrorText message={error} />
    </View>
  );
}

export function ErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <Text variant="caption" tone="error" accessibilityLiveRegion="polite" accessibilityRole="alert">
      {message}
    </Text>
  );
}

export function Wrap({ children }: { children: ReactNode }) {
  const { spacing } = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>{children}</View>;
}

/** Single choice as chips. Tapping the selected chip again clears it when `clearable`. */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  clearable,
}: {
  options: Option<T>[];
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  clearable?: boolean;
}) {
  return (
    <Wrap>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={value === o.value} onPress={() => onChange(clearable && value === o.value ? null : o.value)} />
      ))}
    </Wrap>
  );
}

export function MultiChips<T extends string>({ options, value, onChange }: { options: Option<T>[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <Wrap>
      {options.map((o) => (
        <Chip
          key={o.value}
          label={o.label}
          selected={value.includes(o.value)}
          onPress={() => onChange(value.includes(o.value) ? value.filter((x) => x !== o.value) : [...value, o.value])}
        />
      ))}
    </Wrap>
  );
}

export const parseNumber = (s: string): number | null => {
  const t = s.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/**
 * A numeric text field that keeps what the user typed (e.g. "72.") while reporting a parsed number. Remount it with a
 * new `key` when the unit changes so the displayed text is recomputed.
 */
export function NumberField({
  value,
  onValue,
  format = (n) => String(n),
  ...rest
}: Omit<TextFieldProps, 'value' | 'onChangeText'> & { value: number | null; onValue: (n: number | null) => void; format?: (n: number) => string }) {
  const [text, setText] = useState(value == null ? '' : format(value));
  return (
    <TextField
      keyboardType="decimal-pad"
      {...rest}
      value={text}
      onChangeText={(t) => {
        const cleaned = t.replace(/[^\d.,]/g, '');
        setText(cleaned);
        onValue(parseNumber(cleaned));
      }}
    />
  );
}

/** 24-hour HH:MM text field; four digits typed without a colon become HH:MM. */
export function TimeField({ value, onTime, ...rest }: Omit<TextFieldProps, 'value' | 'onChangeText'> & { value: string | null; onTime: (v: string | null) => void }) {
  return (
    <TextField
      placeholder="HH:MM"
      keyboardType="numbers-and-punctuation"
      maxLength={5}
      {...rest}
      value={value ?? ''}
      onChangeText={(t) => {
        let v = t.replace(/[^\d:]/g, '');
        if (/^\d{4}$/.test(v)) v = `${v.slice(0, 2)}:${v.slice(2)}`;
        onTime(v === '' ? null : v);
      }}
    />
  );
}
