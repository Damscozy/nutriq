import { View } from 'react-native';
import { FieldGroup } from '@/components/forms/fields';
import { OptionTile, TileGrid } from '@/components/ui/OptionTile';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { DIETARY_RESTRICTIONS } from '@/constants/profile-options';
import { useTheme } from '@/theme';
import type { ProfileRestrictions } from '@/types/api';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { useRestrictionsSectionViewModel } from '../../viewmodels/useSectionViewModels';

export function RestrictionsSection({ value, onChange, errors }: SectionEditorProps<ProfileRestrictions>) {
  const { spacing } = useTheme();
  const { state, actions } = useRestrictionsSectionViewModel({ value, onChange });
  const { selected, other } = state;
  return (
    <FieldGroup title="Dietary restrictions" hint="Ways of eating you follow. Choose none if they don’t apply." error={errors.dietary_restrictions}>
      <View style={{ gap: spacing.sm }}>
        <TileGrid>
          {DIETARY_RESTRICTIONS.map((r) => (
            <OptionTile key={r.value} icon={r.icon} label={r.label} selected={selected.has(r.value)} onPress={() => actions.toggle(r.value)} />
          ))}
        </TileGrid>
        {other ? (
          <TextField
            label="Describe your other restriction"
            icon="alert"
            value={other.details ?? ''}
            onChangeText={actions.describeOther}
            maxLength={200}
          />
        ) : null}
        {state.unchecked ? (
          <Text variant="caption" tone="secondary">
            Low sodium and other restrictions are shared with your assistant, but meal plans cannot check them automatically yet.
          </Text>
        ) : null}
      </View>
    </FieldGroup>
  );
}
