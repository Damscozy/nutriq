import { Tabs } from 'expo-router';
import { PlatformPressable } from 'expo-router/react-navigation';

import { TabIcon, type TabIconName } from '@/components/navigation/TabIcon';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useTabsViewModel } from '@/features/startup/presentation/viewmodels/useTabsViewModel';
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
  const { state, actions } = useTabsViewModel();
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
          listeners={{ tabPress: () => actions.tapped(t.name) }}
          options={{
            title: t.title,
            // null takes the tab off the bar.
            ...(state.hidden(t.name) ? { href: null } : {}),
            tabBarAccessibilityLabel: t.title,
            // The active tab wears its screen's colour.
            tabBarIcon: ({ focused }) => (
              <TabIcon name={t.icon} pill={focused ? fields[t.field] : undefined} play={focused ? state.taps(t.name) : 0} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
