import { Button } from '@/components/ui/Button';

export function PurchaseButton({ label, busy, disabled, onPress }: { label: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  return <Button title={label} loading={busy} disabled={disabled} accessibilityHint="Opens the store to confirm the subscription" onPress={onPress} />;
}
