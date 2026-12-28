-- +goose Up
-- Admin dashboard (docs/admin-dashboard.md).

-- 1. Audit trail for admin actions that have no audit table of their own: people, plans, plan features and prices.
CREATE TABLE admin_audit_log (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    entity         text NOT NULL CHECK (entity IN ('user', 'plan', 'plan_feature', 'price_change', 'webhook')),
    entity_key     text NOT NULL,
    action         text NOT NULL,
    actor_user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
    changes        jsonb NOT NULL DEFAULT '{}',
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_log_created_idx ON admin_audit_log (created_at DESC);
CREATE INDEX admin_audit_log_entity_idx ON admin_audit_log (entity, entity_key, created_at DESC);

-- 2. Price changes sent to a store through RevenueCat. Prices themselves are still never stored as NutriQ data: a row
--    is the request, the difference the store reported for it, and what happened.
CREATE TABLE price_changes (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    store           text NOT NULL CHECK (store IN ('app_store', 'play_store', 'test_store')),
    status          text NOT NULL DEFAULT 'preparing' CHECK (status IN
                        ('preparing', 'ready', 'blocked', 'no_change', 'applying', 'applied', 'failed', 'discarded', 'expired')),
    rc_plan_id      text UNIQUE,
    reason          text NOT NULL,
    items           jsonb NOT NULL,             -- what was asked for, with the price at that moment
    options         jsonb NOT NULL DEFAULT '{}', -- start date, keep existing subscribers' price, match other countries
    review          jsonb NOT NULL DEFAULT '{}', -- the differences and warnings RevenueCat reported
    review_hash     text,                       -- of `review`; applying needs the hash of what the admin saw
    error_message   text,
    created_by      uuid REFERENCES users (id) ON DELETE SET NULL,
    applied_by      uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    applied_at      timestamptz
);
CREATE INDEX price_changes_created_idx ON price_changes (created_at DESC);

-- 3. Switches for whole app features. They start on for everyone, so nothing changes until an admin turns one off.
INSERT INTO feature_flags (key, description, enabled, rollout_percentage) VALUES
    ('feature.assistant', 'AI assistant: tab, Home card and chat', true, 100),
    ('feature.recommendations', 'Food suggestions: Home tile and Profile row', true, 100),
    ('feature.households', 'Household: Profile row and food checks for the household', true, 100),
    ('feature.auto_paywall', 'Paywall that opens by itself for free accounts after their first days', true, 100)
ON CONFLICT (key) DO NOTHING;

CREATE INDEX IF NOT EXISTS users_created_idx ON users (created_at DESC, id);

-- +goose Down
DROP INDEX IF EXISTS users_created_idx;
DELETE FROM feature_flags WHERE key IN ('feature.assistant', 'feature.recommendations', 'feature.households', 'feature.auto_paywall');
DROP TABLE price_changes, admin_audit_log;
