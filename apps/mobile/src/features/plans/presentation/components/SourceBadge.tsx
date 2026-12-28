import { Pill } from '@/components/ui/Pill';
import type { MealPlanSummary } from '@/types/api';

/** Plans from the rule-based engine are always labelled as such (contract: source "engine"). */
export function SourceBadge({ source }: { source: MealPlanSummary['source'] }) {
  return <Pill label={source === 'ai' ? 'AI-generated' : 'Rule-based planner'} tone="info" />;
}
