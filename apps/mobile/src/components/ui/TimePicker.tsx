import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Modal, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';
import { Button } from './Button';
import { Text } from './Text';

export interface TimePickerProps {
  title: string;
  value: Date;
  onPick: (d: Date) => void;
  onClose: () => void;
}

/** The iPhone's time wheel with AM and PM, in a sheet. */
export function TimePicker({ title, value, onPick, onClose }: TimePickerProps) {
  const { colors, radii, scheme, spacing } = useTheme();
  const [draft, setDraft] = useState(value);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.background, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, padding: spacing.xl, gap: spacing.md }}>
        <Text variant="h2" accessibilityRole="header">
          {title}
        </Text>
        {/* en_US gives AM and PM even where the phone uses a 24-hour clock. */}
        <DateTimePicker mode="time" display="spinner" locale="en_US" themeVariant={scheme} value={draft} onValueChange={(_, d) => setDraft(d)} style={{ alignSelf: 'center', width: 320 }} />
        <Button title="Set time" onPress={() => onPick(draft)} />
      </SafeAreaView>
    </Modal>
  );
}
