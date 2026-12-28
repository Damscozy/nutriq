import { FormError } from '@/components/forms/FormError';
import { BottomSheet, Button, Text, TextField } from '@/components/ui';
import { Mascot } from '@/components/ui/Mascot';

import { useDeleteAccountViewModel } from '../viewmodels/useDeleteAccountViewModel';

export function DeleteAccountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Delete your account?" stands={<Mascot size={104} mood="calm" />}>
      <Body onClose={onClose} />
    </BottomSheet>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const { state, actions } = useDeleteAccountViewModel();

  return (
    <>
      <Text tone="secondary">
        This can’t be undone. It removes your profile, preferences, meal plans, water and weight logs, and assistant conversations from our servers.
        Download a copy from Profile first if you want to keep it.
      </Text>
      {state.hasPassword ? (
        <TextField label="Password" icon="lock" value={state.typed} onChangeText={actions.setTyped} secureTextEntry secureToggle autoComplete="current-password" />
      ) : (
        <TextField label="Type DELETE to confirm" icon="trash" value={state.typed} onChangeText={actions.setTyped} autoCapitalize="characters" autoCorrect={false} />
      )}
      <FormError message={state.error} />
      <Button title="Delete my account" variant="danger" disabled={!state.canDelete} loading={state.busy} onPress={actions.remove} />
      <Button title="Cancel" variant="ghost" onPress={onClose} />
    </>
  );
}
