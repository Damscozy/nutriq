import { Pill } from '@/components/ui/Pill';
import type { Eligibility } from '@/types/api';

export const ELIGIBILITY_LABELS: Record<Eligibility['status'], { label: string; tone: 'success' | 'warning' | 'error' | 'neutral' }> = {
  eligible: { label: 'Suits you', tone: 'success' },
  excluded: { label: 'Not for you', tone: 'error' },
  requires_review: { label: 'Check first', tone: 'warning' },
  insufficient_data: { label: 'Not enough info', tone: 'neutral' },
};

export function EligibilityBadge({ eligibility }: { eligibility: Eligibility }) {
  const e = ELIGIBILITY_LABELS[eligibility.status];
  return <Pill label={e.label} tone={e.tone} />;
}
