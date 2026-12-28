import { Pill } from '@/components/ui/Pill';
import type { FoodDetail } from '@/types/api';
import { verificationLabel } from '../../domain/usecases/portion';

/** How trustworthy the nutrition values are: verified source, estimate, unverified, incomplete or rejected. */
export function FoodVerificationBadge({ verification }: { verification: Pick<FoodDetail['verification'], 'status' | 'basis'> }) {
  const v = verificationLabel(verification);
  return <Pill label={v.label} tone={v.tone === 'success' ? 'success' : v.tone === 'warning' ? 'warning' : 'neutral'} />;
}
