import { Platform, Switch as NativeSwitch, type SwitchProps } from 'react-native';

import { useTheme } from '@/theme';

/** The phone's switch in the app's colours. Android's own off colour cannot be seen on a white card. */
export function Switch(props: SwitchProps) {
  const { colors } = useTheme();
  return <NativeSwitch trackColor={{ true: colors.primary, false: colors.track }} thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined} {...props} />;
}
