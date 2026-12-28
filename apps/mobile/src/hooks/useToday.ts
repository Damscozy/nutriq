import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { todayISO } from '@/utils/format';

/** Today's date, brought up to date whenever the app returns to the foreground. */
export function useToday(): string {
  const [today, setToday] = useState(() => todayISO());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(todayISO());
    });
    return () => sub.remove();
  }, []);
  return today;
}
