import { View } from 'react-native';
import { ChoiceChips, FieldGroup } from '@/components/forms/fields';
import { Chip } from '@/components/ui/Chip';
import { TextField } from '@/components/ui/TextField';
import { Wrap } from '@/components/ui/Wrap';
import { BIOLOGICAL_SEXES, COUNTRIES, LANGUAGES } from '@/constants/profile-options';
import { useTheme } from '@/theme';
import type { ProfilePersonal } from '@/types/api';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { usePersonalSectionViewModel } from '../../viewmodels/useSectionViewModels';
import { Stack } from './Stack';

export function PersonalSection({ value, onChange, errors }: SectionEditorProps<ProfilePersonal>) {
  const { spacing } = useTheme();
  const { state, actions } = usePersonalSectionViewModel({ value, onChange });
  const { dob, stateName } = state;

  return (
    <Stack>
      <TextField
        label="Full name"
        icon="person"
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
            <TextField label="Day" icon={null} placeholder="DD" keyboardType="number-pad" maxLength={2} value={dob.day} onChangeText={(day) => actions.setDob({ day })} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Month" icon={null} placeholder="MM" keyboardType="number-pad" maxLength={2} value={dob.month} onChangeText={(month) => actions.setDob({ month })} />
          </View>
          <View style={{ flex: 1.4 }}>
            <TextField label="Year" icon={null} placeholder="YYYY" keyboardType="number-pad" maxLength={4} value={dob.year} onChangeText={(year) => actions.setDob({ year })} />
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
              onPress={() => actions.setCountry(c.code)}
            />
          ))}
        </Wrap>
      </FieldGroup>
      {value.country_code === 'NG' ? (
        <FieldGroup title="State (optional)" hint={stateName ? `Selected: ${stateName}` : 'Helps us suggest foods available near you.'} error={errors.region}>
          <TextField label="Search states" icon="search" value={state.stateQuery} onChangeText={actions.setStateQuery} placeholder="e.g. Lagos" autoCapitalize="words" autoCorrect={false} returnKeyType="search" />
          <Wrap>
            {state.states.map((s) => (
              <Chip key={s.code} label={s.name} selected={value.region === s.code} onPress={() => actions.toggleState(s.code)} />
            ))}
          </Wrap>
        </FieldGroup>
      ) : (
        <TextField
          label="Region or city (optional)"
          icon="pin"
          autoCapitalize="words"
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
