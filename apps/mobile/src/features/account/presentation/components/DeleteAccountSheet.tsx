import { useState } from 'react';

import { FormError } from '@/components/forms/FormError';
import { BottomSheet, Button, Text, TextField } from '@/components/ui';
import { errorMessage } from '@/core/domain/errors';
import { useSessionStore } from '@/stores/session-store';
import { deleteMyAccount } from '../../data/datasources/exportFile';

export function DeleteAccountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Delete your account?">
      <Body onClose={onClose} />
    </BottomSheet>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const hasPassword = useSessionStore((s) => s.user?.has_password ?? true);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteMyAccount(hasPassword ? { password } : { confirm: password.trim() });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <Text tone="secondary">
        This can’t be undone. It removes your profile, preferences, meal plans, water and weight logs, and assistant conversations from our servers.
        Download a copy from Profile first if you want to keep it.
      </Text>
      {hasPassword ? (
        <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry secureToggle autoComplete="current-password" />
      ) : (
        <TextField label="Type DELETE to confirm" value={password} onChangeText={setPassword} autoCapitalize="characters" autoCorrect={false} />
      )}
      <FormError message={error} />
      <Button title="Delete my account" variant="danger" disabled={hasPassword ? password.length === 0 : password.trim() !== 'DELETE'} loading={busy} onPress={() => void remove()} />
      <Button title="Cancel" variant="ghost" onPress={onClose} />
    </>
  );
}
