import { View } from 'react-native';

import { Pop } from '@/components/ui/motion';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { PasswordPolicy } from '@/types/api';
import { passwordRules } from '../../domain/validators/schemas';

/** Live checklist under a new-password field. Each rule is announced as met or not met. */
export function PasswordRules({ password, policy }: { password: string; policy: PasswordPolicy }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 2, marginTop: -spacing.xs }} accessibilityLabel="Password requirements">
      {passwordRules(policy).map((r) => {
        const ok = r.test(password);
        return (
          <Pop key={`${r.id}${ok}`}>
          <Text
            variant="caption"
            accessibilityLabel={`${r.label}: ${ok ? 'met' : 'not met'}`}
            style={{ color: ok ? colors.success : colors.textSecondary }}>
            {ok ? '✓' : '○'} {r.label}
          </Text>
          </Pop>
        );
      })}
    </View>
  );
}
