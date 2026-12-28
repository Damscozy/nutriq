-- +goose Up
-- Phase 12: subscription tiers, plans, entitlements and native in-app purchases through RevenueCat (ADR-008).
-- The backend is the only authority on entitlements. Rows here change only from authenticated RevenueCat webhooks
-- or from RevenueCat's REST API, never from a client's claim that a purchase succeeded.

-- 1. Tiers, ranked. rc_entitlement_id is the RevenueCat entitlement identifier that grants the tier.
CREATE TABLE subscription_tiers (
    code              text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]*$'),
    name              text NOT NULL,
    rank              int  NOT NULL UNIQUE,
    rc_entitlement_id text UNIQUE,
    CHECK ((code = 'free') = (rc_entitlement_id IS NULL))
);
INSERT INTO subscription_tiers (code, name, rank, rc_entitlement_id) VALUES
    ('free', 'Free', 0, NULL),
    ('plus', 'Plus', 1, 'plus'),
    ('premium', 'Premium', 2, 'premium');

-- 2. Features that can be granted. `available` is false for a feature the app does not have yet, so it is never
--    advertised on the paywall.
CREATE TABLE subscription_entitlements (
    code        text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]*$'),
    name        text NOT NULL,
    description text NOT NULL,
    sort_order  int  NOT NULL DEFAULT 0,
    available   boolean NOT NULL DEFAULT true
);
INSERT INTO subscription_entitlements (code, name, description, sort_order) VALUES
    ('ai_chat', 'AI nutrition assistant', 'Ask questions about food, meals and your plan.', 10),
    ('advanced_meal_plans', 'Personalised AI and monthly meal plans', 'AI-built plans, monthly plans and AI meal replacements.', 20),
    ('nutrition_insights', 'AI nutrition insights', 'Personal insights from your meals, water and weight.', 30),
    ('advanced_progress_reports', 'Monthly progress reports', 'Month-long summaries of adherence, nutrition and weight.', 40);

-- 3. Which tier gets which feature. daily_limit caps metered features over a rolling 24 hours (NULL = no cap).
CREATE TABLE subscription_tier_entitlements (
    tier        text NOT NULL REFERENCES subscription_tiers (code) ON DELETE CASCADE,
    entitlement text NOT NULL REFERENCES subscription_entitlements (code) ON DELETE CASCADE,
    daily_limit int CHECK (daily_limit IS NULL OR daily_limit > 0),
    PRIMARY KEY (tier, entitlement)
);
INSERT INTO subscription_tier_entitlements (tier, entitlement, daily_limit) VALUES
    ('free', 'ai_chat', 5),
    ('plus', 'ai_chat', 30),
    ('plus', 'advanced_meal_plans', NULL),
    ('plus', 'nutrition_insights', NULL),
    ('premium', 'ai_chat', 100),
    ('premium', 'advanced_meal_plans', NULL),
    ('premium', 'nutrition_insights', NULL),
    ('premium', 'advanced_progress_reports', NULL);

-- 4. Sellable plans. Prices are never stored: the app shows the store's localised price for the product id.
CREATE TABLE subscription_plans (
    code               text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]*$'),
    tier               text NOT NULL REFERENCES subscription_tiers (code),
    name               text NOT NULL,
    billing_interval   text NOT NULL CHECK (billing_interval IN ('none', 'month', 'year')),
    ios_product_id     text UNIQUE,
    android_product_id text UNIQUE,
    rc_package_id      text,
    recommended        boolean NOT NULL DEFAULT false,
    sort_order         int NOT NULL DEFAULT 0,
    is_active          boolean NOT NULL DEFAULT true,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    CHECK ((tier = 'free') = (billing_interval = 'none')),
    CHECK (tier = 'free' OR ios_product_id IS NOT NULL OR android_product_id IS NOT NULL)
);
CREATE UNIQUE INDEX subscription_plans_one_recommended ON subscription_plans ((true)) WHERE recommended AND is_active;
-- Product ids follow the convention in docs/subscriptions.md. Android ids are `<subscription id>:<base plan id>`,
-- the form RevenueCat reports for Google Play.
INSERT INTO subscription_plans (code, tier, name, billing_interval, ios_product_id, android_product_id, rc_package_id, recommended, sort_order) VALUES
    ('free', 'free', 'Free', 'none', NULL, NULL, NULL, false, 0),
    ('plus_monthly', 'plus', 'Plus', 'month', 'nutriq_plus_monthly', 'nutriq_plus:monthly', 'plus_monthly', false, 10),
    ('plus_yearly', 'plus', 'Plus', 'year', 'nutriq_plus_yearly', 'nutriq_plus:yearly', 'plus_yearly', false, 20),
    ('premium_monthly', 'premium', 'Premium', 'month', 'nutriq_premium_monthly', 'nutriq_premium:monthly', 'premium_monthly', false, 30),
    ('premium_yearly', 'premium', 'Premium', 'year', 'nutriq_premium_yearly', 'nutriq_premium:yearly', 'premium_yearly', true, 40);

-- 5. The user's current subscription (one row per user, created at registration).
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_tier_check;
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_status_check;
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_provider_check;
ALTER TABLE subscriptions
    ADD CONSTRAINT subscriptions_tier_fkey FOREIGN KEY (tier) REFERENCES subscription_tiers (code),
    ADD CONSTRAINT subscriptions_status_check CHECK (status IN
        ('active', 'trialing', 'cancelled', 'grace_period', 'billing_issue', 'expired', 'revoked')),
    ADD CONSTRAINT subscriptions_provider_check CHECK (provider IN ('app_store', 'play_store', 'stripe', 'promotional', 'other')),
    ADD COLUMN billing_provider        text CHECK (billing_provider IN ('revenuecat')),
    ADD COLUMN plan_code               text REFERENCES subscription_plans (code),
    ADD COLUMN product_id              text,
    ADD COLUMN period_type             text CHECK (period_type IN ('normal', 'trial', 'intro', 'promotional', 'prepaid')),
    ADD COLUMN will_renew              boolean NOT NULL DEFAULT false,
    ADD COLUMN started_at              timestamptz,
    ADD COLUMN expires_at              timestamptz,
    ADD COLUMN grace_period_expires_at timestamptz,
    ADD COLUMN cancelled_at            timestamptz,
    ADD COLUMN billing_issue_at        timestamptz,
    ADD COLUMN refunded_at             timestamptz,
    ADD COLUMN environment             text CHECK (environment IN ('sandbox', 'production')),
    ADD COLUMN original_transaction_id text,
    ADD COLUMN management_url          text,
    ADD COLUMN last_event_at           timestamptz,
    ADD COLUMN last_synced_at          timestamptz;
UPDATE subscriptions SET tier = 'free' WHERE tier <> 'free';  -- no purchase was ever possible before this phase

-- 6. Provider identities mapped to users. A user's RevenueCat App User ID is their NutriQ user id; anonymous ids
--    and aliases seen in trusted events are recorded too.
CREATE TABLE subscription_provider_customers (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider             text NOT NULL CHECK (provider IN ('revenuecat')),
    provider_customer_id text NOT NULL,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_customer_id)
);
CREATE INDEX subscription_provider_customers_user_idx ON subscription_provider_customers (user_id);

-- 7. Store transactions reported by the provider. Amounts in integer minor units with an ISO 4217 currency.
CREATE TABLE subscription_transactions (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider                text NOT NULL CHECK (provider IN ('revenuecat')),
    provider_transaction_id text NOT NULL,
    original_transaction_id text,
    product_id              text NOT NULL,
    transaction_type        text NOT NULL CHECK (transaction_type IN
        ('initial_purchase', 'renewal', 'non_renewing_purchase', 'product_change', 'refund', 'refund_reversed')),
    store                   text,
    environment             text CHECK (environment IN ('sandbox', 'production')),
    currency                text CHECK (currency ~ '^[A-Z]{3}$'),
    amount_minor            bigint,
    purchased_at            timestamptz,
    expires_at              timestamptz,
    status                  text NOT NULL CHECK (status IN ('completed', 'refunded')),
    metadata                jsonb NOT NULL DEFAULT '{}',
    created_at              timestamptz NOT NULL DEFAULT now(),
    CHECK ((currency IS NULL) = (amount_minor IS NULL)),
    UNIQUE (provider, provider_transaction_id, transaction_type)
);
CREATE INDEX subscription_transactions_user_idx ON subscription_transactions (user_id, created_at DESC);

-- 8. Every webhook delivery, stored before processing. event_id makes processing idempotent.
CREATE TABLE subscription_webhook_events (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider          text NOT NULL CHECK (provider IN ('revenuecat')),
    event_id          text NOT NULL,
    event_type        text NOT NULL,
    app_user_id       text,
    event_at          timestamptz,
    payload           jsonb NOT NULL,
    processing_status text NOT NULL DEFAULT 'pending' CHECK (processing_status IN
        ('pending', 'processed', 'ignored', 'failed')),
    attempts          int NOT NULL DEFAULT 0,
    processed_at      timestamptz,
    error_message     text,
    received_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider, event_id)
);
CREATE INDEX subscription_webhook_events_retry_idx ON subscription_webhook_events (received_at)
    WHERE processing_status IN ('pending', 'failed');

-- 9. Audit trail of subscription changes.
CREATE TABLE subscription_history (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    event_type      text NOT NULL,
    source          text NOT NULL CHECK (source IN ('webhook', 'sync', 'restore', 'system')),
    previous_tier   text,
    new_tier        text NOT NULL,
    previous_status text,
    new_status      text NOT NULL,
    plan_code       text,
    effective_at    timestamptz NOT NULL,
    webhook_event_id uuid REFERENCES subscription_webhook_events (id) ON DELETE SET NULL,
    metadata        jsonb NOT NULL DEFAULT '{}',
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscription_history_user_idx ON subscription_history (user_id, created_at DESC);

-- +goose Down
DROP TABLE subscription_history, subscription_webhook_events, subscription_transactions, subscription_provider_customers;
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_tier_fkey;
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_status_check;
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_provider_check;
UPDATE subscriptions SET tier = 'premium' WHERE tier NOT IN ('free', 'premium');
UPDATE subscriptions SET status = CASE WHEN status IN ('active', 'trialing', 'cancelled', 'grace_period', 'billing_issue') THEN 'active' ELSE 'expired' END;
UPDATE subscriptions SET provider = NULL WHERE provider NOT IN ('app_store', 'play_store');
ALTER TABLE subscriptions
    DROP COLUMN billing_provider, DROP COLUMN plan_code, DROP COLUMN product_id, DROP COLUMN period_type,
    DROP COLUMN will_renew, DROP COLUMN started_at, DROP COLUMN expires_at, DROP COLUMN grace_period_expires_at,
    DROP COLUMN cancelled_at, DROP COLUMN billing_issue_at, DROP COLUMN refunded_at, DROP COLUMN environment,
    DROP COLUMN original_transaction_id, DROP COLUMN management_url, DROP COLUMN last_event_at, DROP COLUMN last_synced_at,
    ADD CONSTRAINT subscriptions_tier_check CHECK (tier IN ('free', 'premium')),
    ADD CONSTRAINT subscriptions_status_check CHECK (status IN ('active', 'expired')),
    ADD CONSTRAINT subscriptions_provider_check CHECK (provider IN ('app_store', 'play_store'));
DROP TABLE subscription_plans, subscription_tier_entitlements, subscription_entitlements, subscription_tiers;
