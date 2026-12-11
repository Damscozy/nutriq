/**
 * Product analytics. Events are typed and their properties are limited to subscription and navigation facts:
 * no health, diet, allergy, weight or free-text data can be attached (the property type allows none).
 *
 * No analytics provider is configured yet, so events go to a pluggable sink. In development they are logged;
 * in production they are dropped until a provider is connected with `setAnalyticsSink`.
 */

export type AnalyticsEvent =
  | 'paywall_viewed'
  | 'paywall_dismissed'
  | 'subscription_plan_selected'
  | 'purchase_started'
  | 'purchase_cancelled'
  | 'purchase_failed'
  | 'purchase_pending'
  | 'purchase_completed'
  | 'purchase_restored'
  | 'subscription_activated'
  | 'subscription_expired'
  | 'subscription_management_opened';

/** The only properties an event may carry. */
export interface AnalyticsProps {
  trigger?: string;
  plan_code?: string;
  tier?: string;
  billing_interval?: string;
  platform?: string;
  error_code?: string;
  has_trial?: boolean;
  source?: string;
}

export type AnalyticsSink = (event: AnalyticsEvent, props: AnalyticsProps) => void;

const ALLOWED: (keyof AnalyticsProps)[] = ['trigger', 'plan_code', 'tier', 'billing_interval', 'platform', 'error_code', 'has_trial', 'source'];

const devSink: AnalyticsSink = (event, props) => {
  console.info(`[analytics] ${event}`, props);
};

let sink: AnalyticsSink | null = typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test' ? devSink : null;

export function setAnalyticsSink(next: AnalyticsSink | null): void {
  sink = next;
}

/** Strips anything not on the allow-list, so a careless caller can't leak extra fields. */
export function sanitize(props: AnalyticsProps = {}): AnalyticsProps {
  const out: Record<string, unknown> = {};
  for (const k of ALLOWED) {
    const v = props[k];
    if (v !== undefined && v !== null && (typeof v === 'boolean' || (typeof v === 'string' && v.length <= 64))) out[k] = v;
  }
  return out as AnalyticsProps;
}

export function track(event: AnalyticsEvent, props?: AnalyticsProps): void {
  try {
    sink?.(event, sanitize(props));
  } catch {
    // Analytics must never break the app.
  }
}
