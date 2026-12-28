import { Dial } from '@/components/ui/Dial';
import type { HeightUnit, ProfileMeasurements, WeightUnit } from '@/types/api';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { useMeasurementsSectionViewModel } from '../../viewmodels/useSectionViewModels';
import { Stack } from './Stack';

const feetAndInches = (n: number) => `${Math.floor(n / 12)}′ ${n % 12}″`;

export function MeasurementsSection({ value, onChange, errors, units }: SectionEditorProps<ProfileMeasurements> & { units: { weight: WeightUnit; height: HeightUnit } }) {
  const { state, actions } = useMeasurementsSectionViewModel({ value, onChange, units });
  return (
    <Stack gap="lg">
      {units.height === 'cm' ? (
        <Dial label="Height" unit="cm" value={value.height_cm} start={165} min={50} max={272} step={1} onChange={(n) => onChange({ height_cm: n })} error={errors.height_cm} />
      ) : (
        <Dial
          label="Height"
          unit=""
          value={state.heightInches}
          start={65}
          min={20}
          max={107}
          step={1}
          format={feetAndInches}
          onChange={actions.setInches}
          error={errors.height_cm}
        />
      )}
      <Dial {...state.weightRuler} label="Current weight" value={state.weight} start={state.weightStart} onChange={actions.setWeight} error={errors.weight_kg} />
      <Dial
        {...state.weightRuler}
        label="Target weight"
        value={state.target}
        start={state.targetStart}
        onChange={actions.setTarget}
        hint={state.targetHint}
        error={errors.target_weight_kg}
      />
    </Stack>
  );
}
