import { View } from 'react-native';
import { ChoiceChips, FieldGroup } from '@/components/forms/fields';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { OptionTile, TileGrid } from '@/components/ui/OptionTile';
import { SelectionCard } from '@/components/ui/SelectionCard';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { ALLERGENS, ALLERGY_SEVERITIES } from '@/constants/profile-options';
import { useTheme } from '@/theme';
import type { Allergy, ProfileAllergies } from '@/types/api';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { useAllergiesSectionViewModel } from '../../viewmodels/useSectionViewModels';

function AllergyDetails({ allergy, label, onChange }: { allergy: Allergy; label: string; onChange: (a: Allergy) => void }) {
  const { spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.sm }}>
      {allergy.allergen === 'custom' ? (
        <TextField label="Allergy" icon="alert" placeholder="e.g. sesame, mango" autoCapitalize="none" value={allergy.custom_name ?? ''} onChangeText={(t) => onChange({ ...allergy, custom_name: t })} maxLength={60} />
      ) : (
        <Text variant="bodyStrong">{label}</Text>
      )}
      <Text variant="caption" tone="secondary">
        How severe is your reaction?
      </Text>
      <ChoiceChips options={ALLERGY_SEVERITIES} value={allergy.severity} onChange={(severity) => onChange({ ...allergy, severity: severity ?? 'unknown' })} />
      <TextField
        label="Details (optional)"
        icon="note"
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
  const { state, actions } = useAllergiesSectionViewModel({ value, onChange });
  const has = state.hasAllergies;
  return (
    <View style={{ gap: spacing.lg }}>
      <FieldGroup title="Do you have any food allergies?" hint="Allergies are safety rules: foods containing them are never suggested." error={errors.allergy_status}>
        <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
          <SelectionCard icon="alert" title="Yes, I have food allergies" selected={has} onPress={actions.answerYes} />
          <SelectionCard icon="check" title="No known food allergies" selected={value.allergy_status === 'none_known'} onPress={actions.answerNone} />
        </View>
      </FieldGroup>
      {has ? (
        <>
          <FieldGroup title="Which ones?" error={errors.allergies}>
            <TileGrid>
              {ALLERGENS.map((a) => (
                <OptionTile key={a.value} icon={a.icon} label={a.label} selected={state.listed.has(a.value)} onPress={() => actions.toggle(a.value)} />
              ))}
            </TileGrid>
            <Button
              title="Add another allergy"
              variant="ghost"
              size="sm"
              fullWidth={false}
              onPress={actions.addCustom}
            />
          </FieldGroup>
          {value.allergies.map((a, i) => (
            <View key={`${a.allergen}-${i}`} style={{ gap: spacing.xs }}>
              <AllergyDetails
                allergy={a}
                label={ALLERGENS.find((x) => x.value === a.allergen)?.label ?? 'Allergy'}
                onChange={(next) => actions.update(i, next)}
              />
              {a.allergen === 'custom' ? (
                <Button title="Remove" variant="ghost" size="sm" fullWidth={false} onPress={() => actions.remove(i)} />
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
