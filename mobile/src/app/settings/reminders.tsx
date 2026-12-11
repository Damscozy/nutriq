import { Stack } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Switch, View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, Chip, ErrorState, Screen, Text, TextField } from '@/components/ui';
import { useReminderSettings, useSaveReminderSettings } from '@/features/reminders/hooks';
import { SLOT_LABELS } from '@/features/plans/model';
import { errorMessage } from '@/services/api/errors';
import { notificationPermission, requestNotificationPermission, speak } from '@/services/notifications/reminders';
import { useTheme } from '@/theme';
import type { MealSlot, ReminderSettings } from '@/types/api';

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const { spacing, colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs }}>
      <View style={{ flex: 1 }}>
        <Text>{label}</Text>
        {hint ? (
          <Text variant="caption" tone="secondary">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: colors.primary }} />
    </View>
  );
}

function Choice<T extends number>({ label, options, value, onChange, unit }: { label: string; options: T[]; value: T; onChange: (v: T) => void; unit: string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label">{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {options.map((o) => (
          <Chip key={o} label={`${o} ${unit}`} selected={value === o} onPress={() => onChange(o)} />
        ))}
      </View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">{title}</Text>
      {children}
    </Card>
  );
}

export default function ReminderSettingsScreen() {
  const query = useReminderSettings();
  if (!query.data) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Reminders & voice' }} />
        {query.isError ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <CardSkeleton />}
      </Screen>
    );
  }
  return <ReminderForm initial={query.data} />;
}

function ReminderForm({ initial }: { initial: ReminderSettings }) {
  const { spacing } = useTheme();
  const save = useSaveReminderSettings();
  const [s, setS] = useState<ReminderSettings>(initial);
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined' | null>(null);

  useEffect(() => {
    void notificationPermission().then(setPermission);
  }, []);

  const set = (patch: Partial<ReminderSettings>) => setS({ ...s, ...patch });
  const timesValid =
    CLOCK.test(s.quiet_hours.start) && CLOCK.test(s.quiet_hours.end) && CLOCK.test(s.hydration_window.start) && CLOCK.test(s.hydration_window.end) &&
    s.hydration_window.start < s.hydration_window.end;

  return (
    <Screen keyboard footer={
      <>
        <FormError message={save.error ? errorMessage(save.error) : !timesValid ? 'Use 24-hour times like 07:30, and start water reminders before they end.' : null} />
        <Button title={save.isSuccess && !save.isPending ? 'Saved' : 'Save'} loading={save.isPending} disabled={!timesValid} onPress={() => save.mutate(s)} />
      </>
    }>
      <Stack.Screen options={{ headerShown: true, title: 'Reminders & voice' }} />

      {permission !== 'granted' ? (
        <Card tone="secondary" style={{ gap: spacing.sm }}>
          <Text variant="bodyStrong">Notifications are off</Text>
          <Text>Reminders are delivered as notifications on this phone. Allow notifications to receive them.</Text>
          <Button
            title={permission === 'denied' ? 'Open settings' : 'Allow notifications'}
            variant="secondary"
            onPress={async () => {
              if (permission === 'denied') return void Linking.openSettings();
              setPermission((await requestNotificationPermission()) ? 'granted' : 'denied');
            }}
          />
        </Card>
      ) : null}

      <Section title="Meal reminders">
        <Toggle label="Remind me before meals" value={s.meal_reminders_enabled} onChange={(v) => set({ meal_reminders_enabled: v })} />
        {s.meal_reminders_enabled ? (
          <>
            <Choice label="How early" unit="min" options={[0, 5, 10, 15, 30]} value={s.lead_minutes} onChange={(v) => set({ lead_minutes: v })} />
            {(Object.keys(SLOT_LABELS) as MealSlot[]).map((slot) => (
              <Toggle
                key={slot}
                label={SLOT_LABELS[slot]}
                value={s.slot_enabled[slot] ?? true}
                onChange={(v) => set({ slot_enabled: { ...s.slot_enabled, [slot]: v } })}
              />
            ))}
          </>
        ) : null}
        <Toggle
          label="Check in on missed meals"
          hint="Asks whether you ate a meal you haven't marked."
          value={s.missed_meal_enabled}
          onChange={(v) => set({ missed_meal_enabled: v })}
        />
        {s.missed_meal_enabled ? (
          <Choice label="Check in after" unit="min" options={[30, 60, 90, 120]} value={s.missed_meal_delay_minutes} onChange={(v) => set({ missed_meal_delay_minutes: v })} />
        ) : null}
        <Choice label="Snooze for" unit="min" options={[5, 10, 15, 30]} value={s.snooze_minutes} onChange={(v) => set({ snooze_minutes: v })} />
      </Section>

      <Section title="Water reminders">
        <Toggle label="Remind me to drink water" value={s.hydration_reminders_enabled} onChange={(v) => set({ hydration_reminders_enabled: v })} />
        {s.hydration_reminders_enabled ? (
          <>
            <Choice label="Every" unit="min" options={[60, 90, 120, 180]} value={s.hydration_interval_minutes} onChange={(v) => set({ hydration_interval_minutes: v })} />
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <TextField label="From" value={s.hydration_window.start} onChangeText={(v) => set({ hydration_window: { ...s.hydration_window, start: v } })} maxLength={5} />
              </View>
              <View style={{ flex: 1 }}>
                <TextField label="Until" value={s.hydration_window.end} onChangeText={(v) => set({ hydration_window: { ...s.hydration_window, end: v } })} maxLength={5} />
              </View>
            </View>
          </>
        ) : null}
      </Section>

      <Section title="Quiet hours">
        <Toggle label="No reminders during quiet hours" value={s.quiet_hours.enabled} onChange={(v) => set({ quiet_hours: { ...s.quiet_hours, enabled: v } })} />
        {s.quiet_hours.enabled ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <TextField label="From" value={s.quiet_hours.start} onChangeText={(v) => set({ quiet_hours: { ...s.quiet_hours, start: v } })} maxLength={5} />
            </View>
            <View style={{ flex: 1 }}>
              <TextField label="Until" value={s.quiet_hours.end} onChangeText={(v) => set({ quiet_hours: { ...s.quiet_hours, end: v } })} maxLength={5} />
            </View>
          </View>
        ) : null}
      </Section>

      <Section title="Voice">
        <Toggle
          label="Read reminders aloud"
          hint="Uses your phone's text-to-speech while NutriQ is open. Nothing is recorded."
          value={s.voice.enabled}
          onChange={(v) => set({ voice: { ...s.voice, enabled: v } })}
        />
        {s.voice.enabled ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {[0.8, 1, 1.2].map((r) => (
                <Chip key={r} label={r === 1 ? 'Normal speed' : r < 1 ? 'Slower' : 'Faster'} selected={s.voice.rate === r} onPress={() => set({ voice: { ...s.voice, rate: r } })} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {[
                { tag: 'en-NG', label: 'English (Nigeria)' },
                { tag: 'en-GB', label: 'English (UK)' },
                { tag: 'en-US', label: 'English (US)' },
              ].map((l) => (
                <Chip key={l.tag} label={l.label} selected={s.voice.language === l.tag} onPress={() => set({ voice: { ...s.voice, language: l.tag } })} />
              ))}
            </View>
            <Button title="Play a sample" variant="ghost" onPress={() => speak('Lunch in 10 minutes. Jollof rice with grilled chicken.', s.voice)} />
          </>
        ) : null}
      </Section>
    </Screen>
  );
}
