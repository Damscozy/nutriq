import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { DataExport } from '@/types/api';


/**
 * Writes the user's data (NDPA data portability) to a file and opens the share sheet so they can save it. The temporary
 * file is removed afterwards so health data doesn't linger in the app's cache.
 */
export async function shareExport(data: DataExport): Promise<'shared' | 'unavailable'> {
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
