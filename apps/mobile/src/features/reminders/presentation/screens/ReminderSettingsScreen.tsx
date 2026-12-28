import { Stack } from 'expo-router';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, Chip, ErrorState, Screen, SectionCard, Text, TimeField, ToggleRow, Wrap } from '@/components/ui';
import { SLOT_LABELS } from '@/features/plans/domain/models/plan';
import { useTheme } from '@/theme';
import type { MealSlot, ReminderSettings } from '@/types/api';

import { useReminderFormViewModel, useReminderSettingsViewModel } from '../viewmodels/useReminderSettingsViewModel';

const VOICE_SPEEDS = [
  { rate: 0.8, label: 'Slower' },
  { rate: 1, label: 'Normal speed' },
  { rate: 1.2, label: 'Faster' },
];
const VOICES = [
  { tag: 'en-NG', label: 'English (Nigeria)' },
  { tag: 'en-GB', label: 'English (UK)' },
  { tag: 'en-US', label: 'English (US)' },
];

const minutes = (n: number) => `${n} min`;
const leadLabel = (n: number) => (n === 0 ? 'At mealtime' : n === 60 ? '1 hour' : minutes(n));

function Choice<T extends number>({ label, options, value, onChange, format = minutes }: { label: string; options: T[]; value: T; onChange: (v: T) => void; format?: (n: number) => string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label">{label}</Text>
      <Wrap>
        {options.map((o) => (
          <Chip key={o} label={format(o)} selected={value === o} onPress={() => onChange(o)} />
        ))}
      </Wrap>
    </View>
  );
}

/** A start and an end time, side by side. */
function TimeRange({ name, value, onChange }: { name: string; value: { start: string; end: string }; onChange: (v: { start?: string; end?: string }) => void }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      <View style={{ flex: 1 }}>
        <TimeField label="From" accessibilityLabel={`${name} from`} value={value.start} onTime={(start) => onChange({ start })} />
      </View>
      <View style={{ flex: 1 }}>
        <TimeField label="Until" accessibilityLabel={`${name} until`} value={value.end} onTime={(end) => onChange({ end })} />
      </View>
    </View>
  );
}

export function ReminderSettingsScreen() {
  const { state, actions } = useReminderSettingsViewModel();
  if (state.settings) return <ReminderForm initial={state.settings} />;
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Reminders & voice' }} />
      {state.error ? <ErrorState error={state.error} onRetry={actions.retry} /> : <CardSkeleton />}
    </Screen>
  );
}

function ReminderForm({ initial }: { initial: ReminderSettings }) {
  const { spacing } = useTheme();
  const { state, actions } = useReminderFormViewModel(initial);
  const { settings: s } = state;
  const { set } = actions;

  return (
    <Screen keyboard footer={
      <>
        <FormError message={state.error} />
        <Button title={state.saved ? 'Saved' : 'Save'} loading={state.saving} disabled={!state.valid} onPress={actions.save} />
      </>
    }>
      <Stack.Screen options={{ headerShown: true, title: 'Reminders & voice' }} />

      {state.notificationsOff ? (
        <Card tone="secondary" style={{ gap: spacing.sm }}>
          <Text variant="bodyStrong">Notifications are off</Text>
          <Text>Reminders are delivered as notifications on this phone. Allow notifications to receive them.</Text>
          <Button
            title={state.mustOpenSettings ? 'Open settings' : 'Allow notifications'}
            variant="secondary"
            onPress={actions.allowNotifications}
          />
        </Card>
      ) : state.mayBeLate ? (
        <Card tone="secondary" style={{ gap: spacing.sm }}>
          <Text variant="bodyStrong">Reminders may arrive late</Text>
          <Text>Android can delay reminders to save battery. Allow alarms and reminders for NutriQ to get them on time.</Text>
          <Button title="Allow on-time reminders" variant="secondary" onPress={actions.allowExactAlarms} />
        </Card>
      ) : null}

      <SectionCard title="Meal reminders">
        <ToggleRow label="Remind me before meals" value={s.meal_reminders_enabled} onChange={(v) => set({ meal_reminders_enabled: v })} />
        {s.meal_reminders_enabled ? (
          <>
            <Choice label="How long before each meal" format={leadLabel} options={[0, 5, 10, 15, 30, 45, 60]} value={s.lead_minutes} onChange={(v) => set({ lead_minutes: v })} />
            {state.example ? (
              <Text variant="caption" tone="secondary">
                {state.example}
              </Text>
            ) : null}
            {(Object.keys(SLOT_LABELS) as MealSlot[]).map((slot) => (
              <ToggleRow
                key={slot}
                label={SLOT_LABELS[slot]}
                value={s.slot_enabled[slot] ?? true}
                onChange={(v) => set({ slot_enabled: { ...s.slot_enabled, [slot]: v } })}
              />
            ))}
          </>
        ) : null}
        <ToggleRow
          label="Check in on missed meals"
          hint="Asks whether you ate a meal you haven't marked."
          value={s.missed_meal_enabled}
          onChange={(v) => set({ missed_meal_enabled: v })}
        />
        {s.missed_meal_enabled ? (
          <Choice label="Check in after" options={[30, 60, 90, 120]} value={s.missed_meal_delay_minutes} onChange={(v) => set({ missed_meal_delay_minutes: v })} />
        ) : null}
        <Choice label="Snooze for" options={[5, 10, 15, 30]} value={s.snooze_minutes} onChange={(v) => set({ snooze_minutes: v })} />
      </SectionCard>

      <SectionCard title="Water reminders">
        <ToggleRow label="Remind me to drink water" value={s.hydration_reminders_enabled} onChange={(v) => set({ hydration_reminders_enabled: v })} />
        {s.hydration_reminders_enabled ? (
          <>
            <Choice label="Every" options={[60, 90, 120, 180]} value={s.hydration_interval_minutes} onChange={(v) => set({ hydration_interval_minutes: v })} />
            <TimeRange name="Water reminders" value={s.hydration_window} onChange={(v) => set({ hydration_window: { ...s.hydration_window, ...v } })} />
          </>
        ) : null}
      </SectionCard>

      <SectionCard title="Quiet hours">
        <ToggleRow label="No reminders during quiet hours" value={s.quiet_hours.enabled} onChange={(v) => set({ quiet_hours: { ...s.quiet_hours, enabled: v } })} />
        {s.quiet_hours.enabled ? (
          <TimeRange name="Quiet hours" value={s.quiet_hours} onChange={(v) => set({ quiet_hours: { ...s.quiet_hours, ...v } })} />
        ) : null}
      </SectionCard>

      <SectionCard title="Voice">
        <ToggleRow
          label="Read reminders aloud"
          hint="Uses your phone's text-to-speech while NutriQ is open. Nothing is recorded."
          value={s.voice.enabled}
          onChange={(v) => set({ voice: { ...s.voice, enabled: v } })}
        />
        {s.voice.enabled ? (
          <>
            <Wrap>
              {VOICE_SPEEDS.map((v) => (
                <Chip key={v.rate} label={v.label} selected={s.voice.rate === v.rate} onPress={() => set({ voice: { ...s.voice, rate: v.rate } })} />
              ))}
            </Wrap>
            <Wrap>
              {VOICES.map((v) => (
                <Chip key={v.tag} label={v.label} selected={s.voice.language === v.tag} onPress={() => set({ voice: { ...s.voice, language: v.tag } })} />
              ))}
            </Wrap>
            <Button title="Play a sample" variant="ghost" onPress={actions.playSample} />
          </>
        ) : null}
      </SectionCard>
    </Screen>
  );
}
