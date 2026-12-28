/**
 * Product analytics. Events are typed and their properties are limited to navigation, usage and subscription
 * facts: no health, diet, allergy, weight, amount or free-text data can be attached (the property type allows
 * none, values must be short identifiers, and the server enforces the same catalogue).
 *
 * Events go to a pluggable sink. Signed-in users who have not opted out get the NutriQ backend sink
 * (services/analytics/backendSink.ts); in development without a session events are logged.
 */

export type AnalyticsEvent =
  | 'app_opened'
  | 'app_left'
  | 'screen_viewed'
  | 'signup_completed'
  | 'onboarding_started'
  | 'onboarding_step_completed'
  | 'onboarding_completed'
  | 'meal_plan_generated'
  | 'meal_logged'
  | 'water_logged'
  | 'food_searched'
  | 'food_viewed'
  | 'assistant_message_sent'
  | 'progress_viewed'
  | 'notification_opened'
  | 'region_changed'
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
  screen?: string;
  method?: string;
  period?: string;
  category?: string;
  country?: string;
  step?: number;
  has_results?: boolean;
}

export type AnalyticsSink = (event: AnalyticsEvent, props: AnalyticsProps) => void;

const ALLOWED: (keyof AnalyticsProps)[] = [
  'trigger', 'plan_code', 'tier', 'billing_interval', 'platform', 'error_code', 'has_trial', 'source',
  'screen', 'method', 'period', 'category', 'country', 'step', 'has_results',
];
/** Short identifiers only: no spaces, so free text can't slip through. */
const TOKEN = /^[A-Za-z0-9_.:-]{1,64}$/;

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
    if (v === undefined || v === null) continue;
    if (typeof v === 'boolean' || (typeof v === 'string' && TOKEN.test(v)) || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 50)) {
      out[k] = v;
    }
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
