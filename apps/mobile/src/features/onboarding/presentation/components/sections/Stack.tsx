import { View } from 'react-native';
import { useTheme } from '@/theme';

export function Stack({ children, gap = 'xl' }: { children: React.ReactNode; gap?: 'lg' | 'xl' }) {
  const { spacing } = useTheme();
  return <View style={{ gap: spacing[gap] }}>{children}</View>;
}
