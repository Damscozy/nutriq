import { useState } from 'react';
import { View } from 'react-native';

import { Mascot, type Mood } from '@/components/ui/Mascot';
import { Title } from '@/components/ui/motion';
import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';

/** The coloured part of an auth page: the title, with Rodo beside it standing on the sheet. Pass it as `stage`. */
export function AuthHeader({ title, subtitle, mood }: { title: string; subtitle: string; mood?: Mood }) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  const size = tight ? 80 : 112;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, paddingTop: spacing.sm, overflow: 'hidden' }}>
      <View style={{ flex: 1, gap: spacing.xs, paddingBottom: spacing.lg }}>
        <Title>{title}</Title>
        <Text>{subtitle}</Text>
      </View>
      <View style={{ marginBottom: -size * 0.07 }}>
        <Mascot size={size} mood={mood} />
      </View>
    </View>
  );
}

/** Rodo covers its eyes while a password field is in use, and lowers one hand when the password is shown. */
export function usePeek(): { mood: Mood; field: { onFocus: () => void; onBlur: () => void; onReveal: (shown: boolean) => void } } {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  return {
    mood: focused ? (shown ? 'sneak' : 'peek') : 'happy',
    field: { onFocus: () => setFocused(true), onBlur: () => setFocused(false), onReveal: setShown },
  };
}
