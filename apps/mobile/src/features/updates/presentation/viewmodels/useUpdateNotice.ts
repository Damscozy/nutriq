import { useUpdates } from 'expo-updates';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { toast } from '@/components/ui/Toast';

import { updateUseCases } from '../../di';

/** Says on any screen that a new version is downloaded, and looks for one each time the person comes back. The phone's own check runs on every start. */
export function useUpdateNotice() {
  const { isUpdatePending } = useUpdates();
  useEffect(() => {
    if (!isUpdatePending) return;
    toast({
      title: 'Update available',
      message: 'A new version is ready. Restart NutriQ to use it.',
      icon: 'phone',
      field: 'sky',
      action: 'Restart',
      onAction: () => void updateUseCases.restart(),
    });
  }, [isUpdatePending]);
  useEffect(() => {
    let checking = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || checking) return;
      checking = true;
      void updateUseCases.check().finally(() => (checking = false));
    });
    return () => sub.remove();
  }, []);
}
