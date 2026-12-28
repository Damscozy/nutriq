import { Pill } from '@/components/ui/Pill';
import type { FoodVerificationStatus } from '@/types/api';

const NOTE: Record<Exclude<FoodVerificationStatus, 'verified'>, string> = {
  estimated: 'Estimate · not yet reviewed',
  unverified: 'Unverified values',
  incomplete: 'Incomplete values',
  rejected: 'Values rejected',
};

export function VerificationNote({ status }: { status: FoodVerificationStatus }) {
  if (status === 'verified') return null;
  return <Pill label={NOTE[status]} tone="warning" />;
}
