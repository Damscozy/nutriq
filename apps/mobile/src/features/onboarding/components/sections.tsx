/**
 * Section editors shared by onboarding steps and profile editing. Each takes the section's API shape, so what is
 * on screen is exactly what is saved.
 */
import { useMemo, useState } from 'react';
import { Switch, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { OptionTile, TileGrid } from '@/components/ui/OptionTile';
import { SelectionCard } from '@/components/ui/SelectionCard';
import { StepSlider } from '@/components/ui/StepSlider';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import {
  ACTIVITY_LEVELS,
  ALLERGENS,
  ALLERGY_SEVERITIES,
  BIOLOGICAL_SEXES,
  BUDGET_PERIODS,
  COUNTRIES,
  CURRENCIES,
  DIETARY_RESTRICTIONS,
  FOOD_CATEGORIES,
  GOALS,
  LANGUAGES,
  MEAL_SIZES,
  NGN_BUDGET_RANGES,
  NIGERIAN_STATES,
  SECONDARY_GOALS,
  SNACK_PREFERENCES,
  WORK_ROUTINES,
} from '@/constants/profile-options';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import type {
  Allergy,
  HeightUnit,
  MealSlotConfig,
  ProfileActivity,
  ProfileAllergies,
  ProfileBudget,
  ProfileFoodPreferences,
  ProfileGoals,
  ProfileMealRoutine,
  ProfileMeasurements,
  ProfilePersonal,
  ProfileRestrictions,
  RestrictionCode,
  WeightUnit,
} from '@/types/api';
import { formatMoney } from '@/utils/format';
import { cmToFeetInches, feetInchesToCm, kgToLb, lbToKg } from '@/utils/units';
import { defaultSlots, normaliseRoutine } from '../services/steps';
import type { SectionEditorProps } from '../types';
import { splitDob } from '../validation/sections';
import { ChoiceChips, ErrorText, FieldGroup, MultiChips, NumberField, parseNumber, TimeField, Wrap } from './fields';

function Stack({ children, gap = 'xl' }: { children: React.ReactNode; gap?: 'lg' | 'xl' }) {
  const { spacing } = useTheme();
  return <View style={{ gap: spacing[gap] }}>{children}</View>;
}

// ---------- 1. Personal ----------

export function PersonalSection({ value, onChange, errors }: SectionEditorProps<ProfilePersonal>) {
  const { spacing } = useTheme();
  const dob = splitDob(value.date_of_birth);
  const [stateQuery, setStateQuery] = useState('');
  const setDob = (patch: Partial<typeof dob>) => {
    const next = { ...dob, ...patch };
    const empty = !next.day && !next.month && !next.year;
    onChange({ date_of_birth: empty ? null : `${next.year}-${next.month}-${next.day}` });
  };
  const states = useMemo(() => {
    const q = stateQuery.trim().toLowerCase();
    return q ? NIGERIAN_STATES.filter((s) => s.name.toLowerCase().includes(q)) : NIGERIAN_STATES;
  }, [stateQuery]);
  const stateName = NIGERIAN_STATES.find((s) => s.code === value.region)?.name;

  return (
    <Stack>
      <TextField
        label="Full name"
        value={value.full_name}
        onChangeText={(full_name) => onChange({ full_name })}
        error={errors.full_name}
        autoComplete="name"
        autoCapitalize="words"
        maxLength={100}
      />
      <FieldGroup title="Date of birth (optional)" hint="Used to estimate your energy needs. You need to be 13 or older." error={errors.date_of_birth}>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <TextField label="Day" placeholder="DD" keyboardType="number-pad" maxLength={2} value={dob.day} onChangeText={(day) => setDob({ day })} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Month" placeholder="MM" keyboardType="number-pad" maxLength={2} value={dob.month} onChangeText={(month) => setDob({ month })} />
          </View>
          <View style={{ flex: 1.4 }}>
            <TextField label="Year" placeholder="YYYY" keyboardType="number-pad" maxLength={4} value={dob.year} onChangeText={(year) => setDob({ year })} />
          </View>
        </View>
      </FieldGroup>
      <FieldGroup title="Biological sex (optional)" hint="Only used for energy estimates. Tap again to clear." error={errors.biological_sex}>
        <ChoiceChips options={BIOLOGICAL_SEXES} value={value.biological_sex} onChange={(biological_sex) => onChange({ biological_sex })} clearable />
      </FieldGroup>
      <FieldGroup title="Country" error={errors.country_code}>
        <Wrap>
          {COUNTRIES.map((c) => (
            <Chip
              key={c.code}
              label={c.name}
              selected={value.country_code === c.code}
              onPress={() => onChange({ country_code: c.code, region: c.code === value.country_code ? value.region : null })}
            />
          ))}
        </Wrap>
      </FieldGroup>
      {value.country_code === 'NG' ? (
        <FieldGroup title="State (optional)" hint={stateName ? `Selected: ${stateName}` : 'Helps us suggest foods available near you.'} error={errors.region}>
          <TextField label="Search states" value={stateQuery} onChangeText={setStateQuery} placeholder="e.g. Lagos" autoCorrect={false} />
          <Wrap>
            {states.map((s) => (
              <Chip key={s.code} label={s.name} selected={value.region === s.code} onPress={() => onChange({ region: value.region === s.code ? null : s.code })} />
            ))}
          </Wrap>
        </FieldGroup>
      ) : (
        <TextField
          label="Region or city (optional)"
          value={value.region ?? ''}
          onChangeText={(t) => onChange({ region: t || null })}
          error={errors.region}
          maxLength={80}
        />
      )}
      <FieldGroup title="Language" error={errors.language}>
        <ChoiceChips options={LANGUAGES} value={value.language} onChange={(language) => language && onChange({ language })} />
      </FieldGroup>
      <FieldGroup title="Units" hint="We always store kilograms and centimetres, and show your choice.">
        <View style={{ gap: spacing.sm }}>
          <Wrap>
            <Chip label="Kilograms (kg)" selected={value.weight_unit === 'kg'} onPress={() => onChange({ weight_unit: 'kg' })} />
            <Chip label="Pounds (lb)" selected={value.weight_unit === 'lb'} onPress={() => onChange({ weight_unit: 'lb' })} />
          </Wrap>
          <Wrap>
            <Chip label="Centimetres (cm)" selected={value.height_unit === 'cm'} onPress={() => onChange({ height_unit: 'cm' })} />
            <Chip label="Feet and inches" selected={value.height_unit === 'ft_in'} onPress={() => onChange({ height_unit: 'ft_in' })} />
          </Wrap>
        </View>
      </FieldGroup>
    </Stack>
  );
}

// ---------- 2. Measurements ----------

function HeightField({ value, unit, onValue, error }: { value: number | null; unit: HeightUnit; onValue: (cm: number | null) => void; error?: string }) {
  const { spacing } = useTheme();
  const fi = value != null ? cmToFeetInches(value) : null;
  const [feet, setFeet] = useState(fi ? String(fi.feet) : '');
  const [inches, setInches] = useState(fi ? String(fi.inches) : '');
  if (unit === 'cm') {
    return <NumberField label="Height" suffix="cm" value={value} onValue={onValue} error={error} format={(n) => String(Math.round(n))} />;
  }
  const set = (f: string, i: string) => {
    setFeet(f);
    setInches(i);
    const fn = parseNumber(f);
    onValue(fn == null ? null : feetInchesToCm(fn, parseNumber(i) ?? 0));
  };
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <TextField label="Height (feet)" suffix="ft" keyboardType="number-pad" maxLength={1} value={feet} onChangeText={(t) => set(t, inches)} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="Inches" suffix="in" keyboardType="number-pad" maxLength={2} value={inches} onChangeText={(t) => set(feet, t)} />
        </View>
      </View>
      <ErrorText message={error} />
    </View>
  );
}

function WeightField({ label, value, unit, onValue, error, hint }: { label: string; value: number | null; unit: WeightUnit; onValue: (kg: number | null) => void; error?: string; hint?: string }) {
  return (
    <NumberField
      key={unit}
      label={label}
      suffix={unit}
      hint={hint}
      value={value == null ? null : unit === 'lb' ? kgToLb(value) : value}
      onValue={(n) => onValue(n == null ? null : unit === 'lb' ? lbToKg(n) : n)}
      error={error}
    />
  );
}

/** Big readout with step buttons, so a target can be set without typing. Stored in kg. */
function TargetWeightCard({ value, current, unit, onValue, error }: { value: number | null; current: number | null; unit: WeightUnit; onValue: (kg: number | null) => void; error?: string }) {
  const { colors, spacing, radii, elevation } = useTheme();
  const { tight } = useResponsive();
  const toUnit = (kg: number) => (unit === 'lb' ? kgToLb(kg) : kg);
  const fromUnit = (n: number) => (unit === 'lb' ? lbToKg(n) : n);
  const step = unit === 'lb' ? 1 : 0.5;
  const shown = value == null ? null : Math.round(toUnit(value) / step) * step;
  const bump = (d: number) => {
    const base = shown ?? Math.round(toUnit(current ?? 70) / step) * step;
    onValue(Math.max(0, Math.round(fromUnit(base + d) * 10) / 10));
  };
  const diff = value != null && current != null ? Math.round(toUnit(current - value) * 10) / 10 : null;
  return (
    <View style={[elevation.card, { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.lg, gap: spacing.sm, borderWidth: 1, borderColor: colors.border }]}>
      <Text variant="label" tone="secondary" align="center">
        Target weight (optional)
      </Text>
      {shown == null ? (
        <Button title="Set a target weight" variant="secondary" onPress={() => bump(0)} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: tight ? spacing.sm : spacing.lg }}>
            <Button title="−" variant="ghost" size="sm" fullWidth={false} accessibilityLabel={`Decrease target by ${step} ${unit}`} onPress={() => bump(-step)} />
            <Text variant="display" maxFontSizeMultiplier={1.1} style={{ color: colors.primary, fontSize: tight ? 36 : 44, lineHeight: 52 }} accessibilityLabel={`Target weight ${shown} ${unit}`}>
              {`${unit === 'lb' ? shown.toFixed(0) : shown.toFixed(1)} `}
              <Text variant="bodyStrong" style={{ color: colors.primary }}>
                {unit}
              </Text>
            </Text>
            <Button title="+" variant="ghost" size="sm" fullWidth={false} accessibilityLabel={`Increase target by ${step} ${unit}`} onPress={() => bump(step)} />
          </View>
          {diff != null && diff !== 0 ? (
            <Text variant="caption" tone="secondary" align="center">
              {`That's ${Math.abs(diff)} ${unit} to ${diff > 0 ? 'lose' : 'gain'}. A steady pace is about ${unit === 'lb' ? '0.5–1 lb' : '0.25–0.5 kg'} a week.`}
            </Text>
          ) : null}
          <Button title="Clear target" variant="ghost" size="sm" onPress={() => onValue(null)} />
        </>
      )}
      <ErrorText message={error} />
    </View>
  );
}

export function MeasurementsSection({ value, onChange, errors, units }: SectionEditorProps<ProfileMeasurements> & { units: { weight: WeightUnit; height: HeightUnit } }) {
  return (
    <Stack gap="lg">
      <Text tone="secondary">All optional. These make energy estimates more accurate. You can add or change them later.</Text>
      <HeightField key={units.height} value={value.height_cm} unit={units.height} onValue={(height_cm) => onChange({ height_cm })} error={errors.height_cm} />
      <WeightField label="Current weight" value={value.weight_kg} unit={units.weight} onValue={(weight_kg) => onChange({ weight_kg })} error={errors.weight_kg} />
      <TargetWeightCard
        value={value.target_weight_kg}
        current={value.weight_kg}
        unit={units.weight}
        onValue={(target_weight_kg) => onChange({ target_weight_kg })}
        error={errors.target_weight_kg}
      />
    </Stack>
  );
}

// ---------- 3. Goals ----------

export function GoalsSection({ value, onChange, errors }: SectionEditorProps<ProfileGoals>) {
  const { spacing } = useTheme();
  return (
    <Stack>
      <FieldGroup title="Main goal" error={errors.goal}>
        <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
          {GOALS.map((g) => (
            <SelectionCard key={g.value} icon={g.icon} title={g.label} description={g.description} selected={value.goal === g.value} onPress={() => onChange({ goal: g.value })} />
          ))}
        </View>
      </FieldGroup>
      <FieldGroup title="Anything else? (optional)" hint="Pick any that matter to you." error={errors.secondary_goals}>
        <MultiChips options={SECONDARY_GOALS} value={value.secondary_goals} onChange={(secondary_goals) => onChange({ secondary_goals })} />
      </FieldGroup>
      <TextField
        label="In your own words (optional)"
        placeholder="e.g. I want more energy for work and to stop skipping breakfast"
        value={value.goal_description ?? ''}
        onChangeText={(t) => onChange({ goal_description: t })}
        error={errors.goal_description}
        multiline
        maxLength={500}
      />
      <Text variant="caption" tone="secondary">
        NutriQ estimates your daily energy needs but does not set a calorie deficit or surplus for you. Speak to a health professional before making large changes.
      </Text>
    </Stack>
  );
}

// ---------- 4. Activity ----------

export function ActivitySection({ value, onChange, errors }: SectionEditorProps<ProfileActivity>) {
  const { spacing } = useTheme();
  return (
    <Stack>
      <FieldGroup title="How active is a typical week?" error={errors.activity_level}>
        <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
          {ACTIVITY_LEVELS.map((a) => (
            <SelectionCard key={a.value} icon={a.icon} title={a.label} description={a.description} selected={value.activity_level === a.value} onPress={() => onChange({ activity_level: a.value })} />
          ))}
        </View>
      </FieldGroup>
      <FieldGroup title="Weekly training days (optional)" hint="Tap a number. Tap it again to clear." error={errors.exercise_days_per_week}>
        <Text variant="h2" align="center" accessibilityLiveRegion="polite">
          {value.exercise_days_per_week == null
            ? 'Not set'
            : `${value.exercise_days_per_week} ${value.exercise_days_per_week === 1 ? 'day' : 'days'} a week`}
        </Text>
        <StepSlider
          min={0}
          max={7}
          value={value.exercise_days_per_week}
          onChange={(exercise_days_per_week) => onChange({ exercise_days_per_week })}
          label="Exercise days per week"
          clearable
        />
      </FieldGroup>
      <FieldGroup title="Work routine (optional)" error={errors.work_routine}>
        <ChoiceChips options={WORK_ROUTINES} value={value.work_routine} onChange={(work_routine) => onChange({ work_routine })} clearable />
      </FieldGroup>
    </Stack>
  );
}

// ---------- 5. Food preferences ----------

export function FoodPreferencesSection({ value, onChange, errors }: SectionEditorProps<ProfileFoodPreferences>) {
  return (
    <Stack>
      <FieldGroup title="What do you enjoy eating?" hint="Pick as many as you like. We lean towards these when suggesting meals." error={errors.food_categories}>
        <MultiChips options={FOOD_CATEGORIES} value={value.food_categories} onChange={(food_categories) => onChange({ food_categories })} />
      </FieldGroup>
      <TextField
        label="Anything else we should know? (optional)"
        placeholder="e.g. I love efo riro, not a fan of okra"
        value={value.food_preference_notes ?? ''}
        onChangeText={(t) => onChange({ food_preference_notes: t })}
        error={errors.food_preference_notes}
        multiline
        maxLength={500}
      />
    </Stack>
  );
}

// ---------- 6a. Dietary restrictions ----------

export function RestrictionsSection({ value, onChange, errors }: SectionEditorProps<ProfileRestrictions>) {
  const { spacing } = useTheme();
  const selected = new Set(value.dietary_restrictions.map((r) => r.restriction));
  const other = value.dietary_restrictions.find((r) => r.restriction === 'other');
  const toggle = (code: RestrictionCode) =>
    onChange({
      dietary_restrictions: selected.has(code)
        ? value.dietary_restrictions.filter((r) => r.restriction !== code)
        : [...value.dietary_restrictions, { restriction: code, details: null }],
    });
  return (
    <FieldGroup title="Dietary restrictions" hint="Ways of eating you follow. Choose none if they don’t apply." error={errors.dietary_restrictions}>
      <View style={{ gap: spacing.sm }}>
        <TileGrid>
          {DIETARY_RESTRICTIONS.map((r) => (
            <OptionTile key={r.value} icon={r.icon} label={r.label} selected={selected.has(r.value)} onPress={() => toggle(r.value)} />
          ))}
        </TileGrid>
        {other ? (
          <TextField
            label="Describe your other restriction"
            value={other.details ?? ''}
            onChangeText={(t) =>
              onChange({ dietary_restrictions: value.dietary_restrictions.map((r) => (r.restriction === 'other' ? { ...r, details: t } : r)) })
            }
            maxLength={200}
          />
        ) : null}
        {selected.has('low_sodium') || other ? (
          <Text variant="caption" tone="secondary">
            Low sodium and other restrictions are shared with your assistant, but meal plans cannot check them automatically yet.
          </Text>
        ) : null}
      </View>
    </FieldGroup>
  );
}

// ---------- 6b. Allergies ----------

function AllergyDetails({ allergy, label, onChange }: { allergy: Allergy; label: string; onChange: (a: Allergy) => void }) {
  const { spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.sm }}>
      {allergy.allergen === 'custom' ? (
        <TextField label="Allergy" placeholder="e.g. sesame, mango" value={allergy.custom_name ?? ''} onChangeText={(t) => onChange({ ...allergy, custom_name: t })} maxLength={60} />
      ) : (
        <Text variant="bodyStrong">{label}</Text>
      )}
      <Text variant="caption" tone="secondary">
        How severe is your reaction?
      </Text>
      <ChoiceChips options={ALLERGY_SEVERITIES} value={allergy.severity} onChange={(severity) => onChange({ ...allergy, severity: severity ?? 'unknown' })} />
      <TextField
        label="Details (optional)"
        placeholder="e.g. includes groundnut oil"
        value={allergy.notes ?? ''}
        onChangeText={(t) => onChange({ ...allergy, notes: t || null })}
        maxLength={200}
      />
    </Card>
  );
}

export function AllergiesSection({ value, onChange, errors }: SectionEditorProps<ProfileAllergies>) {
  const { spacing, colors, radii } = useTheme();
  const has = value.allergy_status === 'has_allergies';
  const listed = new Set(value.allergies.filter((a) => a.allergen !== 'custom').map((a) => a.allergen));
  const setAllergies = (allergies: Allergy[]) => onChange({ allergies });
  const toggle = (code: Allergy['allergen']) =>
    setAllergies(listed.has(code) ? value.allergies.filter((a) => a.allergen !== code) : [...value.allergies, { allergen: code, custom_name: null, severity: 'unknown', notes: null }]);
  return (
    <View style={{ gap: spacing.lg }}>
      <FieldGroup title="Do you have any food allergies?" hint="Allergies are safety rules: foods containing them are never suggested." error={errors.allergy_status}>
        <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
          <SelectionCard icon="alert" title="Yes, I have food allergies" selected={has} onPress={() => onChange({ allergy_status: 'has_allergies' })} />
          <SelectionCard icon="check" title="No known food allergies" selected={value.allergy_status === 'none_known'} onPress={() => onChange({ allergy_status: 'none_known', allergies: [] })} />
        </View>
      </FieldGroup>
      {has ? (
        <>
          <FieldGroup title="Which ones?" error={errors.allergies}>
            <TileGrid>
              {ALLERGENS.map((a) => (
                <OptionTile key={a.value} icon={a.icon} label={a.label} selected={listed.has(a.value)} onPress={() => toggle(a.value)} />
              ))}
            </TileGrid>
            <Button
              title="Add another allergy"
              variant="ghost"
              size="sm"
              fullWidth={false}
              onPress={() => setAllergies([...value.allergies, { allergen: 'custom', custom_name: '', severity: 'unknown', notes: null }])}
            />
          </FieldGroup>
          {value.allergies.map((a, i) => (
            <View key={`${a.allergen}-${i}`} style={{ gap: spacing.xs }}>
              <AllergyDetails
                allergy={a}
                label={ALLERGENS.find((x) => x.value === a.allergen)?.label ?? 'Allergy'}
                onChange={(next) => setAllergies(value.allergies.map((x, j) => (j === i ? next : x)))}
              />
              {a.allergen === 'custom' ? (
                <Button title="Remove" variant="ghost" size="sm" fullWidth={false} onPress={() => setAllergies(value.allergies.filter((_, j) => j !== i))} />
              ) : null}
            </View>
          ))}
          <View accessibilityRole="alert" style={{ backgroundColor: colors.warningSurface, borderRadius: radii.md, padding: spacing.md, gap: spacing.xs }}>
            <Text variant="bodyStrong">About cross-contamination</Text>
            <Text>
              NutriQ leaves out foods that list your allergens, but it cannot know how food is prepared, stored or sold. Traces can get into food through shared
              pots, oil, grinders or packaging. Always check labels and ask how meals are made. For severe allergies, follow your doctor’s advice.
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

// ---------- 7. Meal routine ----------

function SlotRow({ slot, onChange, onRemove }: { slot: MealSlotConfig; onChange: (s: MealSlotConfig) => void; onRemove?: () => void }) {
  const { spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>{slot.label || 'Meal'}</Text>
        <Switch value={slot.enabled} onValueChange={(enabled) => onChange({ ...slot, enabled })} accessibilityLabel={`Include ${slot.label || 'this meal'}`} />
      </View>
      {slot.enabled ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
          {slot.slot === 'custom' ? (
            <View style={{ flex: 1.4 }}>
              <TextField label="Name" value={slot.label} onChangeText={(label) => onChange({ ...slot, label })} maxLength={40} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <TimeField label="Time" value={slot.time} onTime={(time) => onChange({ ...slot, time: time ?? '' })} accessibilityLabel={`${slot.label} time`} />
          </View>
        </View>
      ) : null}
      {onRemove ? <Button title="Remove" variant="ghost" size="sm" fullWidth={false} onPress={onRemove} /> : null}
    </Card>
  );
}

export function MealRoutineSection({ value, onChange, errors }: SectionEditorProps<ProfileMealRoutine>) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  const prefs = value.meal_preferences;
  const setSlots = (meal_slots: MealSlotConfig[]) => onChange(normaliseRoutine({ ...value, meal_slots }));
  return (
    <Stack>
      <FieldGroup title="How many meals a day?" error={errors.meal_frequency}>
        <Wrap>
          {([2, 3, 4, 5] as const).map((n) => (
            <Chip key={n} label={`${n} meals`} selected={value.meal_frequency === n} onPress={() => onChange({ meal_frequency: n, meal_slots: defaultSlots(n) })} />
          ))}
          <Chip label="Custom" selected={value.meal_frequency === null} onPress={() => onChange({ meal_frequency: null })} />
        </Wrap>
      </FieldGroup>
      <FieldGroup title="Meal times" hint={`24-hour times in ${value.timezone}, from your device.`} error={errors.meal_slots}>
        {value.meal_slots.map((s, i) => (
          <SlotRow
            key={`${s.slot}-${i}`}
            slot={s}
            onChange={(next) => setSlots(value.meal_slots.map((x, j) => (j === i ? next : x)))}
            onRemove={s.slot === 'custom' ? () => setSlots(value.meal_slots.filter((_, j) => j !== i)) : undefined}
          />
        ))}
        {value.meal_slots.length < 8 ? (
          <Button
            title="Add a custom meal"
            variant="ghost"
            onPress={() => onChange({ meal_frequency: null, meal_slots: [...value.meal_slots, { slot: 'custom', label: 'Custom meal', time: '17:00', enabled: true }] })}
          />
        ) : null}
      </FieldGroup>
      <FieldGroup title="Meal sizes (optional)" error={errors.meal_preferences}>
        {(['breakfast', 'lunch', 'dinner'] as const).map((m) => (
          <View key={m} style={{ gap: spacing.xs }}>
            <Text variant="label">{m === 'breakfast' ? 'Breakfast' : m === 'lunch' ? 'Lunch' : 'Dinner'}</Text>
            <ChoiceChips options={MEAL_SIZES} value={prefs[m]} onChange={(v) => onChange({ meal_preferences: { ...prefs, [m]: v ?? undefined } })} clearable />
          </View>
        ))}
        <View style={{ gap: spacing.xs }}>
          <Text variant="label">Snacks</Text>
          <ChoiceChips options={SNACK_PREFERENCES} value={prefs.snacks} onChange={(v) => onChange({ meal_preferences: { ...prefs, snacks: v ?? undefined } })} clearable />
        </View>
      </FieldGroup>
      <View style={{ flexDirection: tight ? 'column' : 'row', gap: spacing.sm }}>
        <View style={tight ? undefined : { flex: 1 }}>
          <TimeField label="Usually wake at" placeholder="06:30" value={value.wake_time} onTime={(wake_time) => onChange({ wake_time })} error={errors.wake_time} />
        </View>
        <View style={tight ? undefined : { flex: 1 }}>
          <TimeField label="Usually sleep at" placeholder="22:30" value={value.sleep_time} onTime={(sleep_time) => onChange({ sleep_time })} error={errors.sleep_time} />
        </View>
      </View>
    </Stack>
  );
}

// ---------- 8. Budget ----------

export function BudgetSection({ value, onChange, errors }: SectionEditorProps<ProfileBudget>) {
  const { spacing } = useTheme();
  const enabled = value.budget_period != null;
  const period = value.budget_period ?? 'weekly';
  const ranges = value.currency === 'NGN' ? NGN_BUDGET_RANGES[period] : [];
  const isRange = (r: { min: number; max: number }) => value.budget_min_amount === r.min && value.budget_amount === r.max;
  const custom = enabled && !ranges.some(isRange);
  const per = period === 'daily' ? 'day' : period === 'weekly' ? 'week' : 'month';
  return (
    <Stack>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>Set a food budget</Text>
        <Switch
          value={enabled}
          onValueChange={(on) => onChange(on ? { budget_period: 'weekly' } : { budget_period: null, budget_amount: null, budget_min_amount: null })}
          accessibilityLabel="Set a food budget"
        />
      </View>
      {enabled ? (
        <>
          <FieldGroup title="Budget period" error={errors.budget_period}>
            <ChoiceChips
              options={BUDGET_PERIODS}
              value={value.budget_period}
              onChange={(p) => p && onChange({ budget_period: p, budget_amount: null, budget_min_amount: null })}
            />
          </FieldGroup>
          <FieldGroup title="Currency" error={errors.currency}>
            <Wrap>
              {CURRENCIES.map((c) => (
                <Chip key={c} label={c} selected={value.currency === c} onPress={() => onChange({ currency: c, budget_amount: null, budget_min_amount: null })} />
              ))}
            </Wrap>
          </FieldGroup>
          {ranges.length > 0 ? (
            <FieldGroup title={`Typical range per ${per}`}>
              <Wrap>
                {ranges.map((r) => (
                  <Chip
                    key={r.min}
                    label={`${formatMoney(r.min, value.currency)} – ${formatMoney(r.max, value.currency)}`}
                    selected={isRange(r)}
                    onPress={() => onChange({ budget_min_amount: r.min, budget_amount: r.max })}
                  />
                ))}
              </Wrap>
            </FieldGroup>
          ) : null}
          <NumberField
            key={`${value.currency}-${period}-${custom}`}
            label={ranges.length ? `Or a custom amount per ${per}` : `Amount per ${per}`}
            suffix={value.currency}
            keyboardType="number-pad"
            value={custom ? value.budget_amount : null}
            onValue={(n) => onChange({ budget_amount: n, budget_min_amount: null })}
            error={errors.budget_amount}
          />
          <Text variant="caption" tone="secondary" style={{ marginTop: -spacing.sm }}>
            Food prices change often and differ by market. Costs NutriQ shows are estimates to help you plan, not guaranteed prices.
          </Text>
        </>
      ) : (
        <Text tone="secondary">No problem. You can add a budget later from your profile.</Text>
      )}
    </Stack>
  );
}
