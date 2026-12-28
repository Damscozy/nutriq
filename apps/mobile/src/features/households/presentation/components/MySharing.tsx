import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, SectionCard, Switch, Text, TextField } from '@/components/ui';
import { useTheme } from '@/theme';
import type { HouseholdMember } from '@/types/api';

import { useMySharingViewModel } from '../viewmodels/useHouseholdViewModel';

/** What the person lets their household see. */
export function MySharing({ me }: { me: HouseholdMember }) {
  const { spacing } = useTheme();
  const { state, actions } = useMySharingViewModel(me);
  return (
    <SectionCard title="Your sharing">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text>Share my allergies and diet</Text>
          <Text tone="secondary" variant="caption">
            Lets your household see them and check foods against them. Your weight, goals, meals and other health
            details are never shared. You can turn this off at any time.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Share my allergies and diet"
          value={state.sharing}
          disabled={state.saving}
          onValueChange={actions.setSharing}
        />
      </View>
      <TextField label="Name shown to your household" icon="person" autoCapitalize="words" autoComplete="name" textContentType="name" value={state.name} onChangeText={actions.setName} maxLength={40} />
      {state.nameChanged ? (
        <Button title="Save name" variant="secondary" onPress={actions.saveName} />
      ) : null}
      <FormError message={state.error} />
    </SectionCard>
  );
}
