import { Text } from '@/components/ui/Text';

/** "12 foods", read out when it changes. Nothing until the total is known. */
export function FoodCount({ total, suffix = '' }: { total: number | undefined; suffix?: string }) {
  if (total === undefined) return null;
  return (
    <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
      {total} {total === 1 ? 'food' : 'foods'}
      {suffix}
    </Text>
  );
}
