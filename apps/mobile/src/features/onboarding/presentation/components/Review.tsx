import { Pressable, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import { summarise, type SummaryRow } from '../../domain/usecases/summary';
import type { OnboardingAnswers } from '../../domain/models/onboarding';

export const REVIEW_SECTIONS: { key: keyof ReturnType<typeof summarise>; title: string; step: number }[] = [
  { key: 'personal', title: 'About you', step: 1 },
  { key: 'measurements', title: 'Measurements', step: 2 },
  { key: 'goals', title: 'Goals', step: 3 },
  { key: 'activity', title: 'Activity', step: 4 },
  { key: 'preferences', title: 'Food preferences', step: 5 },
  { key: 'restrictions', title: 'Restrictions and allergies', step: 6 },
  { key: 'routine', title: 'Meal routine', step: 7 },
  { key: 'budget', title: 'Budget', step: 8 },
];

export function SummaryCard({
  title,
  rows,
  onEdit,
  status,
}: {
  title: string;
  rows: SummaryRow[];
  onEdit: () => void;
  status?: { tone: 'warning' | 'error'; text: string };
}) {
  const { spacing, colors } = useTheme();
  const { tight } = useResponsive();
  return (
    <Card style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="h2" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${title}`} onPress={onEdit} hitSlop={8} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
          <Text variant="label" tone="primary">
            Edit
          </Text>
        </Pressable>
      </View>
      {status ? (
        <Text variant="caption" tone={status.tone}>
          {status.text}
        </Text>
      ) : null}
      {rows.map((r) => (
        <View key={r.label} style={{ flexDirection: tight ? 'column' : 'row', gap: tight ? 0 : spacing.md, paddingVertical: spacing.xs, borderTopWidth: 1, borderColor: colors.border }}>
          <Text tone="secondary" style={tight ? undefined : { width: 110 }}>
            {r.label}
          </Text>
          <Text style={tight ? undefined : { flex: 1 }}>{r.value}</Text>
        </View>
      ))}
    </Card>
  );
}

export function Review({
  answers,
  onEdit,
  unsynced,
  rejected,
}: {
  answers: OnboardingAnswers;
  onEdit: (step: number) => void;
  unsynced: number[];
  rejected: Record<number, string>;
}) {
  const { spacing } = useTheme();
  const s = summarise(answers);
  return (
    <View style={{ gap: spacing.md }}>
      {REVIEW_SECTIONS.map((sec) => (
        <SummaryCard
          key={sec.key}
          title={sec.title}
          rows={s[sec.key]}
          onEdit={() => onEdit(sec.step)}
          status={
            rejected[sec.step]
              ? { tone: 'error', text: `Needs attention: ${rejected[sec.step]}` }
              : unsynced.includes(sec.step)
                ? { tone: 'warning', text: 'Saved on this phone. Not synced yet.' }
                : undefined
          }
        />
      ))}
    </View>
  );
}
