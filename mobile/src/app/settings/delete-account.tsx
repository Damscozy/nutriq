import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, Screen, Text, TextField } from '@/components/ui';
import { deleteMyAccount } from '@/features/account/data';
import { errorMessage } from '@/services/api/errors';
import { useTheme } from '@/theme';

export default function DeleteAccount() {
  const { spacing } = useTheme();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = () =>
    Alert.alert('Delete your account?', 'This permanently deletes your profile, plans, logs and chats. It cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          setError(null);
          try {
            await deleteMyAccount(password);
          } catch (e) {
            setError(errorMessage(e));
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <Screen keyboard>
      <Stack.Screen options={{ headerShown: true, title: 'Delete account' }} />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">This can’t be undone</Text>
        <Text>
          Deleting your account removes your profile, preferences, meal plans, water and weight logs, and assistant conversations from our servers.
          Download a copy from Profile first if you want to keep it.
        </Text>
      </Card>
      <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry secureToggle autoComplete="current-password" />
      <FormError message={error} />
      <Button title="Delete my account" variant="danger" disabled={password.length === 0} loading={busy} onPress={confirm} />
    </Screen>
  );
}
