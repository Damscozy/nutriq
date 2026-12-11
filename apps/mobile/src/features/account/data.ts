import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { accountApi } from '@/services/api/endpoints';
import { useSessionStore } from '@/stores/session-store';

/**
 * Downloads the user's data (NDPA data portability) and opens the share sheet so they can save it. The temporary
 * file is removed afterwards so health data doesn't linger in the app's cache.
 */
export async function exportMyData(): Promise<'shared' | 'unavailable'> {
  const data = await accountApi.exportData();
  const json = JSON.stringify(data, null, 2);
  if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) return 'unavailable';
  const file = new File(Paths.cache, `nutriq-export-${data.exported_at.slice(0, 10)}.json`);
  file.create({ overwrite: true });
  await file.write(json);
  try {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your NutriQ data', UTI: 'public.json' });
  } finally {
    try {
      file.delete();
    } catch {
      // already gone
    }
  }
  return 'shared';
}

/**
 * Permanently deletes the account, then clears everything on this device. Password accounts confirm with their
 * password; Google-only accounts (no password) confirm by typing DELETE.
 */
export async function deleteMyAccount(body: { password?: string; confirm?: string }): Promise<void> {
  await accountApi.deleteAccount(body);
  await useSessionStore.getState().signOut({ remote: false });
}
