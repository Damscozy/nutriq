import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { PlanValidation } from '@/types/api';

export function ValidationPanel({ validation, onValidate, validating }: { validation: PlanValidation | null; onValidate?: () => void; validating?: boolean }) {
  const { colors, spacing } = useTheme();
  const errors = validation?.issues.filter((i) => i.severity === 'error') ?? [];
  const warnings = validation?.issues.filter((i) => i.severity === 'warning') ?? [];
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs }}>
        <Text variant="bodyStrong">Nutrition check</Text>
        {validation ? <Pill label={validation.valid ? 'Passed' : `${errors.length} to fix`} tone={validation.valid ? 'success' : 'error'} /> : null}
      </View>
      {!validation ? <Text tone="secondary">This plan has not been checked yet.</Text> : null}
      {errors.map((i, n) => (
        <Text key={`e${n}`} tone="error" variant="caption">
          • {i.message}
          {i.date ? ` (${i.date})` : ''}
        </Text>
      ))}
      {warnings.map((i, n) => (
        <Text key={`w${n}`} variant="caption" style={{ color: colors.textSecondary }}>
          ⚠︎ {i.message}
          {i.date ? ` (${i.date})` : ''}
        </Text>
      ))}
      {onValidate ? <Button title="Check again" variant="secondary" size="sm" loading={validating} onPress={onValidate} /> : null}
    </Card>
  );
}
