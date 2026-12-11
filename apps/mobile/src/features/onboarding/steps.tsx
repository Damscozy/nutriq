import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { Button, Card, Chip, SelectionCard, Text, TextField } from '@/components/ui';
import { ACTIVITY_LEVELS, ALLERGENS, COUNTRIES, CUISINES, CURRENCIES, DIETS, GOALS, INTOLERANCES, labelFor, WORK_ROUTINES } from '@/constants/labels';
import { useTheme } from '@/theme';
import type { MealSlotConfig } from '@/types/api';
import { formatMoney } from '@/utils/format';
import { cmToFeetInches, feetInchesToCm, kgToLb, lbToKg } from '@/utils/units';
import { FoodPicker } from './FoodPicker';
import { composeDob, defaultSlots, type OnboardingDraft } from './model';

export interface StepProps {
  draft: OnboardingDraft;
  update: (patch: Partial<OnboardingDraft>) => void;
  errors: Record<string, string>;
  goTo?: (step: number) => void;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="bodyStrong">{title}</Text>
      {children}
    </View>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  const { spacing } = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>{children}</View>;
}

const num = (s: string): number | null => {
  const n = Number(s.replace(',', '.'));
  return s.trim() === '' || !Number.isFinite(n) ? null : n;
};

function toggle(list: string[], v: string): string[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function WelcomeStep({ draft }: StepProps) {
  const { spacing } = useTheme();
  const steps = [
    ['About you', 'A few basics so estimates fit your body.'],
    ['Your goal and diet', 'What you want to achieve and how you eat.'],
    ['Foods you love (and don’t)', 'Favourites, dislikes, allergies and exclusions.'],
    ['Your day and budget', 'When you eat and what you can spend.'],
  ];
  return (
    <View style={{ gap: spacing.lg }}>
      <Text variant="display" accessibilityRole="header">
        Hi{draft.first_name ? ` ${draft.first_name}` : ''}! Let’s get to know you.
      </Text>
      <Text tone="secondary">
        It takes about 3 minutes. Your answers help NutriQ suggest meals you’ll actually enjoy, at times that suit your day. You can change any of it later.
      </Text>
      {steps.map(([t, b], i) => (
        <View key={t} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' }}>
          <Text variant="h2" tone="primary">
            {i + 1}
          </Text>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{t}</Text>
            <Text tone="secondary">{b}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function PersonalStep({ draft, update, errors }: StepProps) {
  const { spacing } = useTheme();
  const imperial = draft.unit_system === 'imperial';
  const fi = draft.height_cm ? cmToFeetInches(draft.height_cm) : null;
  const [feet, setFeet] = useState(fi ? String(fi.feet) : '');
  const [inches, setInches] = useState(fi ? String(fi.inches) : '');
  const setImperialHeight = (f: string, i: string) => {
    setFeet(f);
    setInches(i);
    const fn = num(f);
    update({ height_cm: fn == null ? null : feetInchesToCm(fn, num(i) ?? 0) });
  };
  const weightText = (kg: number | null) => (kg == null ? '' : String(imperial ? kgToLb(kg) : kg));
  const setWeight = (key: 'weight_kg' | 'target_weight_kg', s: string) => {
    const n = num(s);
    update({ [key]: n == null ? null : imperial ? lbToKg(n) : n });
  };
  return (
    <View style={{ gap: spacing.lg }}>
      <Text variant="h1" accessibilityRole="header">
        A little about you
      </Text>
      <TextField label="First name" value={draft.first_name} onChangeText={(t) => update({ first_name: t })} error={errors.first_name} autoComplete="given-name" />
      <Section title="Date of birth">
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <TextField label="Day" placeholder="DD" keyboardType="number-pad" maxLength={2} value={draft.dob_day} onChangeText={(t) => update({ dob_day: t })} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Month" placeholder="MM" keyboardType="number-pad" maxLength={2} value={draft.dob_month} onChangeText={(t) => update({ dob_month: t })} />
          </View>
          <View style={{ flex: 1.4 }}>
            <TextField label="Year" placeholder="YYYY" keyboardType="number-pad" maxLength={4} value={draft.dob_year} onChangeText={(t) => update({ dob_year: t })} />
          </View>
        </View>
        {errors.dob ? (
          <Text variant="caption" tone="error">
            {errors.dob}
          </Text>
        ) : composeDob(draft.dob_day, draft.dob_month, draft.dob_year) ? null : (
          <Text variant="caption" tone="secondary">
            Used to estimate your energy needs.
          </Text>
        )}
      </Section>
      <Section title="Sex (used for energy calculations)">
        <Wrap>
          {(
            [
              ['female', 'Female'],
              ['male', 'Male'],
              ['other', 'Other'],
              ['prefer_not_to_say', 'Prefer not to say'],
            ] as const
          ).map(([v, l]) => (
            <Chip key={v} label={l} selected={draft.gender === v} onPress={() => update({ gender: v })} />
          ))}
        </Wrap>
      </Section>
      <Section title="Country">
        <Wrap>
          {COUNTRIES.map((c) => (
            <Chip key={c.code} label={c.name} selected={draft.country_code === c.code} onPress={() => update({ country_code: c.code, currency: c.currency })} />
          ))}
        </Wrap>
      </Section>
      <Section title="Units">
        <Wrap>
          <Chip label="Metric (cm, kg)" selected={!imperial} onPress={() => update({ unit_system: 'metric' })} />
          <Chip label="Imperial (ft, lb)" selected={imperial} onPress={() => update({ unit_system: 'imperial' })} />
        </Wrap>
      </Section>
      {imperial ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <TextField label="Height" suffix="ft" keyboardType="number-pad" value={feet} onChangeText={(t) => setImperialHeight(t, inches)} error={errors.height_cm} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label=" " suffix="in" keyboardType="number-pad" value={inches} onChangeText={(t) => setImperialHeight(feet, t)} accessibilityLabel="Height inches" />
          </View>
        </View>
      ) : (
        <TextField
          label="Height"
          suffix="cm"
          keyboardType="decimal-pad"
          value={draft.height_cm == null ? '' : String(draft.height_cm)}
          onChangeText={(t) => update({ height_cm: num(t) })}
          error={errors.height_cm}
        />
      )}
      <TextField
        label="Current weight"
        suffix={imperial ? 'lb' : 'kg'}
        keyboardType="decimal-pad"
        defaultValue={weightText(draft.weight_kg)}
        key={`w-${draft.unit_system}`}
        onChangeText={(t) => setWeight('weight_kg', t)}
        error={errors.weight_kg}
      />
      <TextField
        label="Target weight (optional)"
        suffix={imperial ? 'lb' : 'kg'}
        keyboardType="decimal-pad"
        defaultValue={weightText(draft.target_weight_kg)}
        key={`t-${draft.unit_system}`}
        onChangeText={(t) => setWeight('target_weight_kg', t)}
        error={errors.target_weight_kg}
      />
    </View>
  );
}

export function GoalStep({ draft, update, errors }: StepProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="h1" accessibilityRole="header">
        What would you like to achieve?
      </Text>
      {GOALS.map((g) => (
        <SelectionCard key={g.value} title={g.label} description={g.description} selected={draft.goal === g.value} onPress={() => update({ goal: g.value })} />
      ))}
      {errors.goal ? <Text tone="error">{errors.goal}</Text> : null}
    </View>
  );
}

export function DietStep({ draft, update, errors }: StepProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="h1" accessibilityRole="header">
        How do you eat?
      </Text>
      {DIETS.map((d) => (
        <SelectionCard key={d.value} title={d.label} description={d.description} selected={draft.diet_type === d.value} onPress={() => update({ diet_type: d.value })} />
      ))}
      {draft.diet_type === 'other' ? (
        <TextField label="Describe your diet" value={draft.diet_type_other} onChangeText={(t) => update({ diet_type_other: t })} error={errors.diet_type_other} maxLength={60} />
      ) : null}
      {errors.diet_type ? <Text tone="error">{errors.diet_type}</Text> : null}
    </View>
  );
}

export function FoodPreferencesStep({ draft, update, errors }: StepProps) {
  const { spacing } = useTheme();
  const [ingredient, setIngredient] = useState('');
  const addIngredient = () => {
    const v = ingredient.trim().toLowerCase();
    if (v && !draft.excluded_ingredients.includes(v)) update({ excluded_ingredients: [...draft.excluded_ingredients, v] });
    setIngredient('');
  };
  return (
    <View style={{ gap: spacing.xl }}>
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Foods you love, and foods you don’t
        </Text>
        <Text tone="secondary">Pick as many or as few as you like. Allergies are always respected.</Text>
      </View>
      <FoodPicker label="Favourite foods" selected={draft.favourite_foods} onChange={(v) => update({ favourite_foods: v })} country={draft.country_code} exclude={draft.disliked_foods} />
      <FoodPicker label="Foods you dislike" selected={draft.disliked_foods} onChange={(v) => update({ disliked_foods: v })} country={draft.country_code} exclude={draft.favourite_foods} />
      {errors.disliked_foods ? <Text tone="error">{errors.disliked_foods}</Text> : null}
      <Section title="Ingredients to avoid">
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <TextField label="Ingredient" placeholder="e.g. beans, pork, pepper" value={ingredient} onChangeText={setIngredient} onSubmitEditing={addIngredient} returnKeyType="done" />
          </View>
          <Button title="Add" variant="secondary" fullWidth={false} onPress={addIngredient} disabled={!ingredient.trim()} />
        </View>
        <Wrap>
          {draft.excluded_ingredients.map((i) => (
            <Chip key={i} label={i} onRemove={() => update({ excluded_ingredients: draft.excluded_ingredients.filter((x) => x !== i) })} />
          ))}
        </Wrap>
      </Section>
      <Section title="Allergies">
        <Wrap>
          {ALLERGENS.map((a) => (
            <Chip key={a.value} label={a.label} selected={draft.allergies.includes(a.value)} onPress={() => update({ allergies: toggle(draft.allergies, a.value) })} />
          ))}
        </Wrap>
      </Section>
      <Section title="Intolerances">
        <Wrap>
          {INTOLERANCES.map((a) => (
            <Chip key={a.value} label={a.label} selected={draft.intolerances.includes(a.value)} onPress={() => update({ intolerances: toggle(draft.intolerances, a.value) })} />
          ))}
        </Wrap>
      </Section>
      <Section title="Preferred cuisines">
        <Wrap>
          {CUISINES.map((c) => (
            <Chip key={c.value} label={c.label} selected={draft.preferred_cuisines.includes(c.value)} onPress={() => update({ preferred_cuisines: toggle(draft.preferred_cuisines, c.value) })} />
          ))}
        </Wrap>
      </Section>
    </View>
  );
}

function SlotRow({ slot, onChange }: { slot: MealSlotConfig; onChange: (s: MealSlotConfig) => void }) {
  const { spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="bodyStrong">{slot.label || 'Meal'}</Text>
        <Switch value={slot.enabled} onValueChange={(enabled) => onChange({ ...slot, enabled })} accessibilityLabel={`${slot.label} enabled`} />
      </View>
      {slot.enabled ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {slot.slot === 'custom' ? (
            <View style={{ flex: 1.4 }}>
              <TextField label="Name" value={slot.label} onChangeText={(label) => onChange({ ...slot, label })} maxLength={40} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <TextField label="Time" placeholder="HH:MM" keyboardType="numbers-and-punctuation" maxLength={5} value={slot.time} onChangeText={(time) => onChange({ ...slot, time })} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

export function LifestyleStep({ draft, update, errors }: StepProps) {
  const { spacing } = useTheme();
  const setSlots = (meal_slots: MealSlotConfig[]) => update({ meal_slots });
  return (
    <View style={{ gap: spacing.xl }}>
      <Text variant="h1" accessibilityRole="header">
        Your daily routine
      </Text>
      <Section title="How active are you?">
        {ACTIVITY_LEVELS.map((a) => (
          <SelectionCard key={a.value} title={a.label} description={a.description} selected={draft.activity_level === a.value} onPress={() => update({ activity_level: a.value })} />
        ))}
        {errors.activity_level ? <Text tone="error">{errors.activity_level}</Text> : null}
      </Section>
      <Section title="Exercise days per week">
        <Wrap>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
            <Chip key={n} label={String(n)} selected={draft.exercise_days_per_week === n} onPress={() => update({ exercise_days_per_week: n })} />
          ))}
        </Wrap>
      </Section>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <TextField label="Usually wake at" placeholder="06:30" keyboardType="numbers-and-punctuation" maxLength={5} value={draft.wake_time} onChangeText={(t) => update({ wake_time: t })} error={errors.wake_time} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="Usually sleep at" placeholder="22:30" keyboardType="numbers-and-punctuation" maxLength={5} value={draft.sleep_time} onChangeText={(t) => update({ sleep_time: t })} error={errors.sleep_time} />
        </View>
      </View>
      <Section title="Work routine">
        <Wrap>
          {WORK_ROUTINES.map((w) => (
            <Chip key={w.value} label={w.label} selected={draft.work_routine === w.value} onPress={() => update({ work_routine: w.value })} />
          ))}
        </Wrap>
      </Section>
      <Section title="How many times a day do you like to eat?">
        <Wrap>
          {([3, 4, 5] as const).map((n) => (
            <Chip key={n} label={`${n} meals`} selected={draft.meal_frequency === n} onPress={() => update({ meal_frequency: n, meal_slots: defaultSlots(n) })} />
          ))}
          <Chip label="Custom" selected={draft.meal_frequency === 'custom'} onPress={() => update({ meal_frequency: 'custom' })} />
        </Wrap>
        {draft.meal_slots.map((s, i) => (
          <SlotRow key={`${s.slot}-${i}`} slot={s} onChange={(next) => setSlots(draft.meal_slots.map((x, j) => (j === i ? next : x)))} />
        ))}
        {draft.meal_frequency === 'custom' && draft.meal_slots.length < 8 ? (
          <Button
            title="Add a custom meal"
            variant="ghost"
            onPress={() => setSlots([...draft.meal_slots, { slot: 'custom', label: 'Custom meal', time: '17:00', enabled: true }])}
          />
        ) : null}
        {errors.meal_slots ? <Text tone="error">{errors.meal_slots}</Text> : null}
        {Object.entries(errors)
          .filter(([k]) => k.startsWith('meal_slots.'))
          .slice(0, 1)
          .map(([k, m]) => (
            <Text key={k} tone="error">
              {m}
            </Text>
          ))}
      </Section>
    </View>
  );
}

export function BudgetStep({ draft, update, errors }: StepProps) {
  const { spacing } = useTheme();
  const example = draft.currency === 'NGN' ? (draft.budget_period === 'daily' ? 4000 : 25000) : draft.budget_period === 'daily' ? 15 : 100;
  return (
    <View style={{ gap: spacing.xl }}>
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          Do you have a food budget?
        </Text>
        <Text tone="secondary">We’ll favour affordable local foods that fit it. Prices are estimates and vary by market.</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="bodyStrong">Set a budget</Text>
        <Switch value={draft.budget_enabled} onValueChange={(v) => update({ budget_enabled: v })} accessibilityLabel="Set a budget" />
      </View>
      {draft.budget_enabled ? (
        <>
          <Wrap>
            <Chip label="Per day" selected={draft.budget_period === 'daily'} onPress={() => update({ budget_period: 'daily' })} />
            <Chip label="Per week" selected={draft.budget_period === 'weekly'} onPress={() => update({ budget_period: 'weekly' })} />
          </Wrap>
          <Section title="Currency">
            <Wrap>
              {CURRENCIES.map((c) => (
                <Chip key={c} label={c} selected={draft.currency === c} onPress={() => update({ currency: c })} />
              ))}
            </Wrap>
          </Section>
          <TextField
            label={`Amount ${draft.budget_period === 'daily' ? 'per day' : 'per week'}`}
            suffix={draft.currency}
            keyboardType="number-pad"
            value={draft.budget_amount == null ? '' : String(draft.budget_amount)}
            onChangeText={(t) => update({ budget_amount: num(t.replace(/[^\d.]/g, '')) })}
            hint={`For example ${formatMoney(example, draft.currency)}`}
            error={errors.budget_amount}
          />
        </>
      ) : (
        <Text tone="secondary">No problem. You can add one later from your profile.</Text>
      )}
    </View>
  );
}

function SummaryRow({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  const { spacing, colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}. Edit`}
      onPress={onEdit}
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, borderBottomWidth: 1, borderColor: colors.border, minHeight: 48 }}>
      <View style={{ flex: 1 }}>
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
        <Text>{value}</Text>
      </View>
      <Text variant="label" tone="primary">
        Edit
      </Text>
    </Pressable>
  );
}

export function SummaryStep({ draft, goTo }: StepProps) {
  const { spacing } = useTheme();
  const edit = (s: number) => () => goTo?.(s);
  const list = (xs: string[]) => (xs.length ? xs.join(', ') : 'None');
  const enabledMeals = draft.meal_slots.filter((s) => s.enabled);
  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="h1" accessibilityRole="header">
        Here’s what you told us
      </Text>
      <Card>
        <SummaryRow label="Name" value={draft.first_name || '—'} onEdit={edit(2)} />
        <SummaryRow label="Date of birth" value={composeDob(draft.dob_day, draft.dob_month, draft.dob_year) ?? '—'} onEdit={edit(2)} />
        <SummaryRow
          label="Height and weight"
          value={`${draft.height_cm ?? '—'} cm · ${draft.weight_kg ?? '—'} kg${draft.target_weight_kg ? ` → ${draft.target_weight_kg} kg` : ''}`}
          onEdit={edit(2)}
        />
        <SummaryRow label="Goal" value={labelFor(GOALS, draft.goal)} onEdit={edit(3)} />
        <SummaryRow label="Diet" value={draft.diet_type === 'other' ? draft.diet_type_other : labelFor(DIETS, draft.diet_type)} onEdit={edit(4)} />
        <SummaryRow label="Favourite foods" value={list(draft.favourite_foods.map((f) => f.name))} onEdit={edit(5)} />
        <SummaryRow label="Disliked foods" value={list(draft.disliked_foods.map((f) => f.name))} onEdit={edit(5)} />
        <SummaryRow label="Avoid" value={list(draft.excluded_ingredients)} onEdit={edit(5)} />
        <SummaryRow label="Allergies" value={list(draft.allergies.map((a) => ALLERGENS.find((x) => x.value === a)?.label ?? a))} onEdit={edit(5)} />
        <SummaryRow label="Activity" value={labelFor(ACTIVITY_LEVELS, draft.activity_level)} onEdit={edit(6)} />
        <SummaryRow label="Meals" value={enabledMeals.map((m) => `${m.label} ${m.time}`).join(' · ')} onEdit={edit(6)} />
        <SummaryRow
          label="Budget"
          value={draft.budget_enabled && draft.budget_amount ? `${formatMoney(draft.budget_amount, draft.currency)} per ${draft.budget_period === 'daily' ? 'day' : 'week'}` : 'No budget'}
          onEdit={edit(7)}
        />
      </Card>
    </View>
  );
}

export function AIPersonalisationStep({ draft, update, errors }: StepProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.lg }}>
      <Text variant="h1" accessibilityRole="header">
        Meet your nutrition assistant
      </Text>
      <Text tone="secondary">
        Your assistant uses your goal, diet, food preferences, allergies, routine and budget to propose a personalised meal programme. It only suggests foods from our
        catalogue, and every meal’s nutrition is calculated by NutriQ, not guessed.
      </Text>
      <Card tone="secondary" style={{ gap: spacing.xs }}>
        <Text variant="bodyStrong">You stay in control</Text>
        <Text tone="secondary">
          Nothing is activated automatically. You’ll review each proposed meal, accept or replace it, and confirm the final plan yourself.
        </Text>
      </Card>
      <SelectionCard
        multi
        title="I understand and want a personalised plan"
        description="NutriQ gives general guidance, not medical advice. Talk to a professional if you are pregnant or managing a health condition."
        selected={draft.ai_consent}
        onPress={() => update({ ai_consent: !draft.ai_consent })}
      />
      {errors.ai_consent ? <Text tone="error">{errors.ai_consent}</Text> : null}
    </View>
  );
}
