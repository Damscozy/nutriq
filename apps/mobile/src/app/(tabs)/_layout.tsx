import { Tabs } from 'expo-router';

import { TabIcon, type TabIconName } from '@/components/navigation/TabIcon';
import { useReminderSync } from '@/features/reminders/hooks';
import { fontFamilies, useTheme } from '@/theme';

const TABS: { name: string; title: string; icon: TabIconName }[] = [
  { name: 'index', title: 'Home', icon: 'home' },
  { name: 'plan', title: 'My Plan', icon: 'plan' },
  { name: 'assistant', title: 'Assistant', icon: 'assistant' },
  { name: 'progress', title: 'Progress', icon: 'progress' },
  { name: 'profile', title: 'Profile', icon: 'profile' },
];

export default function TabsLayout() {
  const { colors, shadows } = useTheme();
  // Signed-in and onboarded: keep local meal/water reminders in step with the plan and settings.
  useReminderSync();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopWidth: 0, ...shadows.md },
        tabBarLabelStyle: { fontFamily: fontFamilies.medium, fontSize: 11 },
        tabBarAllowFontScaling: false,
      }}>
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{ title: t.title, tabBarAccessibilityLabel: t.title, tabBarIcon: ({ color }) => <TabIcon name={t.icon} color={String(color)} /> }}
        />
      ))}
    </Tabs>
  );
}
