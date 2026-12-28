import { router, type Href } from 'expo-router';
import { Linking } from 'react-native';

import { legalUrls } from '@/config/legal';
import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { usePreferencesStore } from '@/stores/preferences-store';
import type { ThemePreference } from '@/types/api';

import { useProfile, useUpdateProfile } from '../queries';

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

export function useProfileViewModel() {
  const user = useSessionStore((s) => s.user);
  const profile = useProfile();
  const update = useUpdateProfile();
  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const open = (href: Href) => () => router.push(href);
  const openPage = (url: string | null) => (url ? () => void Linking.openURL(url) : undefined);
  return {
    state: {
      name: user?.full_name || user?.first_name,
      email: user?.email,
      profile: profile.data,
      loading: profile.isPending,
      error: profile.isError && !profile.data ? profile.error : null,
      theme,
      themes: THEMES,
    },
    actions: {
      retry: () => void profile.refetch(),
      setTheme: (t: ThemePreference) => {
        setTheme(t);
        update.mutate({ theme: t });
      },
      openReminders: open('/settings/reminders'),
      openAppIcon: open('/settings/app-icon'),
      openRegion: open('/settings/region'),
      openFeedback: open('/feedback'),
      openTerms: openPage(legalUrls.terms),
      openPrivacy: openPage(legalUrls.privacy),
    },
  };
}
