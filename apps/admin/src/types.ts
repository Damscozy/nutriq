export type Role = 'user' | 'admin' | 'nutrition_data_manager' | 'analyst';
export type Tier = 'free' | 'plus' | 'premium';

export interface Me {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  setup: {
    environment: string;
    ai: boolean;
    purchase_sync: boolean;
    purchase_webhook: boolean;
    pricing: boolean;
    accepts_sandbox: boolean;
    revenuecat_project: string;
  };
}

export interface DayValue {
  day: string;
  value: number;
}
export interface SubscriberGroup {
  plan_code: string;
  tier: string;
  status: string;
  environment: string;
  is_trial: boolean;
  users: number;
}
export interface WebhookCount {
  status: string;
  events: number;
  last_at: string;
}
export interface Overview {
  users: { total: number; last_7_days: number; previous_7_days: number; onboarded: number; suspended: number };
  signups: DayValue[];
  subscribers: SubscriberGroup[];
  open_feedback: number;
  webhooks_30d: WebhookCount[];
  open_price_change: PriceChange | null;
}

export interface Flag {
  key: string;
  description: string;
  enabled: boolean;
  environments: string[];
  countries: string[];
  tiers: string[];
  rollout_percentage: number;
  allow_user_ids: string[];
  deny_user_ids: string[];
  updated_at: string;
}

export interface Experiment {
  id: string;
  key: string;
  name: string;
  hypothesis: string;
  status: 'draft' | 'running' | 'paused' | 'completed' | 'rolled_back';
  variants: { key: string; weight: number }[];
  allocation_percentage: number;
  environments: string[];
  countries: string[];
  tiers: string[];
  primary_metric: string;
  guardrail_metrics: string[];
  winning_variant: string | null;
  started_at: string | null;
  ended_at: string | null;
  updated_at: string;
}
export interface ExperimentResults {
  experiment: Experiment;
  variants: { variant: string; assigned: number; exposed: number; metrics: Record<string, { converted_users: number; total_value: number; conversion_rate: number | null }> }[];
}

export interface Plan {
  code: string;
  tier: Tier;
  name: string;
  billing_interval: string;
  ios_product_id: string | null;
  android_product_id: string | null;
  recommended: boolean;
  sort_order: number;
  is_active: boolean;
  subscribers: number;
}
export interface PlanFeature {
  code: string;
  name: string;
  description: string;
  available: boolean;
  metered: boolean;
  tiers: Partial<Record<string, { granted: boolean; daily_limit: number | null }>>;
}
export interface Catalogue {
  plans: Plan[];
  tiers: { code: string; name: string }[];
  features: PlanFeature[];
}

export type Store = 'app_store' | 'play_store' | 'test_store';
export interface RegionPrice {
  region: string;
  currency: string;
  amount_micros: number;
  scheduled_micros?: number;
  scheduled_on?: string;
}
export interface ProductPrices {
  product_id: string;
  plan_code: string;
  plan_name: string;
  billing_interval: string;
  plan_active: boolean;
  store_identifier: string;
  store_status: string;
  approved: boolean;
  prices: RegionPrice[];
  error: string | null;
}
export interface Pricing {
  store: Store;
  stores: { store: Store; connected: boolean }[];
  products: ProductPrices[];
  open_change: PriceChange | null;
}
export interface Warning {
  severity: string;
  field: string;
  message: string;
}
export interface PriceChange {
  id: string;
  store: Store;
  status: 'preparing' | 'ready' | 'blocked' | 'no_change' | 'applying' | 'applied' | 'failed' | 'discarded' | 'expired';
  reason: string;
  items: {
    product_id: string;
    plan_code: string;
    plan_name: string;
    billing_interval: string;
    store_identifier: string;
    region: string;
    currency: string;
    from_micros: number | null;
    to_micros: number;
    large: boolean;
  }[];
  options: { start_date: string | null; keep_existing_price: boolean; match_other_countries: boolean };
  review: { items: { store_identifier: string; diff: { field: string; from_value: unknown; to_value: unknown }[] | null; warnings: Warning[] | null; error: string | null }[]; warnings: Warning[] };
  review_hash: string | null;
  error: string | null;
  created_at: string;
  applied_at: string | null;
}

export interface Transaction {
  id: string;
  user_id: string;
  email: string;
  product_id: string;
  type: string;
  store: string | null;
  environment: string | null;
  currency: string | null;
  amount_minor: number | null;
  status: string;
  at: string;
}
export interface Revenue {
  from: string;
  to: string;
  totals: { environment: string; currency: string; store: string; payments: number; net_minor: number; refunded_minor: number }[];
  subscribers: SubscriberGroup[];
  transactions: Transaction[];
  webhooks_30d: WebhookCount[];
  webhook_events: { id: string; type: string; status: string; attempts: number; error: string | null; received_at: string }[];
}

export interface Person {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  status: string;
  email_verified: boolean;
  auth_provider: string;
  onboarded: boolean;
  country_code: string;
  tier: string;
  subscription_status: string;
  created_at: string;
  /** Set until an invited person has chosen their own password. */
  invite_expires_at: string | null;
}
/** `expires_at` is null for someone who already had an account and keeps their password. */
export interface Invite {
  user_id: string;
  expires_at: string | null;
  email_sent: boolean;
}
export interface PersonDetail extends Omit<Person, 'tier' | 'subscription_status' | 'country_code'> {
  last_session_at: string | null;
  subscription: {
    tier: string;
    tier_name: string;
    status: string;
    plan_code: string | null;
    store: string | null;
    environment: string | null;
    is_trial: boolean;
    will_renew: boolean;
    expires_at: string | null;
    last_synced_at: string | null;
  };
  history: { id: string; event_type: string; previous_tier: string | null; new_tier: string; new_status: string; effective_at: string }[];
  transactions: Transaction[];
}

export interface Food {
  id: string;
  slug: string;
  name: string;
  category_name: string;
  food_type: string;
  description: string;
  has_nutrition: boolean;
  per_100g: Record<string, number> | null;
  allergens: string[];
  allergen_status: string;
  status: string;
}
export interface FoodDetail extends Food {
  verification: { status: string; basis: string; reviewed_at: string | null; summary: string };
  nutrients: { code: string; name: string; unit: string; amount: number; per_quantity: number; per_unit: string; basis: string; verification_status: string; source_reference: string | null }[];
}
export interface FoodQuality {
  active: number;
  verified: number;
  estimated: number;
  unverified: number;
  incomplete: number;
  rejected: number;
  allergens_incomplete: number;
  archived: number;
  issues: Record<string, string[]>;
}
export interface ImportJob {
  id: string;
  format: string;
  mode: string;
  filename: string | null;
  status: string;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  error: string | null;
  created_at: string;
  errors?: { record: number; slug: string | null; outcome: string; field: string | null; message: string }[];
}

export interface Feedback {
  id: string;
  kind: string;
  rating: number | null;
  area: string;
  message: string;
  food_id: string | null;
  food_name?: string | null;
  correction: { field: string; suggested_value: string; source: string | null } | null;
  platform: string | null;
  app_version: string | null;
  screen: string | null;
  status: string;
  priority?: string;
  resolution_note: string | null;
  created_at: string;
  attachments?: { id: string; width: number; height: number }[];
  attachment_count?: number;
}

export interface Region {
  country_code: string;
  name: string;
  default_currency: string;
  default_language: string;
  supported_languages: string[];
  default_timezone: string;
  measurement_system: string;
  date_format: string;
  first_day_of_week: number;
  status: 'active' | 'beta' | 'disabled';
  food_coverage: string;
  sort_order: number;
}
export interface Currency {
  code: string;
  name: string;
  symbol: string;
  minor_unit: number;
  enabled: boolean;
}

export interface Analytics {
  from: string;
  to: string;
  dau: DayValue[];
  wau: number;
  mau: number;
  active_in_range: number;
  signups: number;
  paid_starts: number;
  churned: number;
  paid_subscribers: number;
  active_by_country: { country_code: string; users: number | null; suppressed: boolean }[];
}

export interface AuditEntry {
  area: string;
  entity_key: string;
  label: string;
  action: string;
  changes: unknown;
  actor_email: string | null;
  created_at: string;
}

export interface ScreensReport {
  now_minutes: number;
  now: { screen: string; people: number }[];
  screens: { screen: string; people: number; views: number; visits: number; exits: number }[];
  accounts: { created: number; verified: number; onboarded: number; planned: number };
  onboarding: { step: number; people: number }[];
  onboarding_finished: number;
}

export type HealthState = 'failing' | 'unsteady' | 'working' | 'no_calls' | 'not_set_up';
export interface HealthItem {
  name: string;
  state: HealthState;
  calls: number;
  failures: number;
  refused: number;
  average_ms: number;
  slowest_ms: number;
  last_ok_at: string | null;
  last_failure_at: string | null;
}
export interface HealthReport {
  as_of: string;
  minutes: number;
  endpoints: HealthItem[];
  providers: HealthItem[];
  failures: { kind: 'endpoint' | 'provider'; name: string; reason: string; request_id: string | null; at: string }[];
}

export interface MessageInput {
  id: string;
  channel: 'push' | 'email';
  kind: 'news' | 'service';
  content: { subject: string; title: string; body: string; screen: string; stories: { title: string; body: string }[] };
  audience: { tiers: string[]; countries: string[] };
}
export interface Message extends Omit<MessageInput, 'content'> {
  content: Partial<MessageInput['content']> & { title: string; body: string };
  status: 'sending' | 'sent' | 'cancelled';
  sent_by: string | null;
  created_at: string;
  finished_at: string | null;
  counts: Partial<Record<'queued' | 'sending' | 'accepted' | 'sent' | 'failed' | 'skipped', number>>;
  errors: Record<string, number>;
}
export interface Reach {
  people: number;
  phones: number;
}
