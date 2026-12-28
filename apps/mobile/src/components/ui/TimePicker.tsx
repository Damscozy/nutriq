import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';

import { useTheme } from '@/theme';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Sticker } from './Sticker';

export interface TimePickerProps {
  title: string;
  value: Date;
  onPick: (d: Date) => void;
  onClose: () => void;
}

/** The iPhone's time wheel with AM and PM, in a sheet. */
export function TimePicker({ title, value, onPick, onClose }: TimePickerProps) {
  const { scheme } = useTheme();
  const [draft, setDraft] = useState(value);
  return (
    <BottomSheet visible onClose={onClose} title={title} stands={<Sticker name="clock" size={84} />} footer={<Button title="Set time" onPress={() => onPick(draft)} />}>
      {/* en_US gives AM and PM even where the phone uses a 24-hour clock. */}
      <DateTimePicker mode="time" display="spinner" locale="en_US" themeVariant={scheme} value={draft} onValueChange={(_, d) => setDraft(d)} style={{ alignSelf: 'center', width: 320 }} />
    </BottomSheet>
  );
}
