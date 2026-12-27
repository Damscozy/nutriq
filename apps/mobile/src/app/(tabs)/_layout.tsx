import { Tabs } from 'expo-router';
import { PlatformPressable } from 'expo-router/react-navigation';
import { useState } from 'react';

import { TabIcon, type TabIconName } from '@/components/navigation/TabIcon';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useReminderSync } from '@/features/reminders/hooks';
import { useSeasonEnd } from '@/features/seasons/hooks';
import { useAutoPaywall } from '@/features/subscriptions/hooks/useAutoPaywall';
import { useWidgetSync } from '@/features/widget/useWidgetSync';
import { useUpdateOnReturn } from '@/services/updates/ota';
import { fontFamilies, useTheme, type FieldName } from '@/theme';

const TABS: { name: string; title: string; icon: TabIconName; field: FieldName }[] = [
  { name: 'index', title: 'Home', icon: 'home', field: 'yolk' },
  { name: 'plan', title: 'My Plan', icon: 'plan', field: 'leaf' },
  { name: 'assistant', title: 'Assistant', icon: 'assistant', field: 'lilac' },
  { name: 'progress', title: 'Progress', icon: 'progress', field: 'sky' },
  { name: 'profile', title: 'Profile', icon: 'profile', field: 'peach' },
];

export default function TabsLayout() {
  const { colors, fields } = useTheme();
  const reduceMotion = useReduceMotion();
  // The tab bar keeps an active and an inactive copy of every icon mounted, so only the tap itself can start a movement.
  const [tap, setTap] = useState({ tab: '', count: 0 });
  // Signed-in and onboarded: keep local meal/water reminders in step with the plan and settings.
  useReminderSync();
  useWidgetSync();
  useAutoPaywall();
  useSeasonEnd();
  useUpdateOnReturn();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // The coloured pill already answers the tap; Android's grey circle would cover it.
        tabBarButton: (p) => <PlatformPressable {...p} android_ripple={{ color: 'transparent' }} />,
        animation: reduceMotion ? 'none' : 'shift',
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopWidth: 0, elevation: 0 },
        tabBarLabelStyle: { fontFamily: fontFamilies.medium, fontSize: 11 },
        tabBarAllowFontScaling: false,
        // Beside the icon (the wide-screen default), the label would run into the coloured pill.
        tabBarLabelPosition: 'below-icon',
      }}>
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          listeners={{ tabPress: () => setTap(({ count }) => ({ tab: t.name, count: count + 1 })) }}
          options={{
            title: t.title,
            tabBarAccessibilityLabel: t.title,
            // The active tab wears its screen's colour.
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name={t.icon} color={String(color)} active={focused ? { pill: fields[t.field], paper: colors.surface } : undefined} play={focused && tap.tab === t.name ? tap.count : 0} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
