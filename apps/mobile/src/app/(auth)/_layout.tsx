import { Stack } from 'expo-router';

import { FirstRunTheme, lightTheme } from '@/theme';

export default function AuthLayout() {
  return (
    <FirstRunTheme>
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: lightTheme.fields.yolk } }} />
    </FirstRunTheme>
  );
}
