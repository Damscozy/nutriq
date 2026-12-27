import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { sizes, useTheme, type FieldName } from '@/theme';
import { Card } from './Card';
import { Sticker, type StickerName } from './Sticker';
import { Switch } from './Switch';
import { Text } from './Text';

/** A titled card of rows with a line between them. */
export function ListSection({ title, children }: { title: string; children: ReactNode }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="h2" accessibilityRole="header">
        {title}
      </Text>
      <Card style={{ paddingVertical: spacing.xs }}>
        {Children.toArray(children).map((row, i) => (
          <Fragment key={i}>
            {i > 0 ? <View style={{ height: 1, backgroundColor: colors.border }} /> : null}
            {row}
          </Fragment>
        ))}
      </Card>
    </View>
  );
}

interface RowProps {
  title: string;
  /** What is set now. Cut after two lines unless `full`. */
  subtitle?: string | null;
  full?: boolean;
  tone?: 'default' | 'warning' | 'error';
  icon?: StickerName;
  field?: FieldName;
  /** A word in place of the arrow, such as "Check". */
  action?: string;
  disabled?: boolean;
  onPress?: () => void;
  toggle?: { value: boolean; onChange: (v: boolean) => void };
  /** Controls that belong to the row, below it. */
  children?: ReactNode;
}

export function ListRow({ title, subtitle, full, tone = 'default', icon, field = 'sky', action, disabled, onPress, toggle, children }: RowProps) {
  const { colors, fields, spacing } = useTheme();
  // With very large text the words need the sticker's room.
  const roomy = useWindowDimensions().fontScale < 1.6;
  const body = (
    <>
      {icon && roomy ? (
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: fields[field] }}>
          <Sticker name={icon} size={30} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" tone={tone === 'error' ? 'error' : 'default'}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone={tone === 'warning' ? 'warning' : 'secondary'} numberOfLines={full || toggle || !roomy ? undefined : 2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {toggle ? (
        <Switch accessibilityLabel={title} value={toggle.value} disabled={disabled} onValueChange={toggle.onChange} />
      ) : action ? (
        <Text variant="label" tone="primary">
          {action}
        </Text>
      ) : onPress ? (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M9 5l7 7-7 7" />
        </Svg>
      ) : null}
    </>
  );
  const row = { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizes.minTouch + spacing.md, paddingVertical: spacing.sm } as const;
  return (
    <View style={children ? { paddingBottom: spacing.md } : undefined}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action ? `${title}, ${action}` : title}
          accessibilityValue={subtitle ? { text: subtitle } : undefined}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onPress}
          style={({ pressed }) => [row, { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 }]}>
          {body}
        </Pressable>
      ) : (
        <View style={row}>{body}</View>
      )}
      {children}
    </View>
  );
}
