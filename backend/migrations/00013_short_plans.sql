-- +goose Up
-- Plus is sold for 7 days, 1 month or 3 months and Premium for 1 or 3 months (docs/subscriptions.md). Yearly plans are
-- no longer offered. Their rows stay so a yearly purchase is still recognised. `quarter` is 3 months.
ALTER TABLE subscription_plans DROP CONSTRAINT subscription_plans_billing_interval_check;
ALTER TABLE subscription_plans ADD CONSTRAINT subscription_plans_billing_interval_check
    CHECK (billing_interval IN ('none', 'week', 'month', 'quarter', 'year'));
UPDATE subscription_plans SET is_active = false, recommended = false, updated_at = now() WHERE code IN ('plus_yearly', 'premium_yearly');
INSERT INTO subscription_plans (code, tier, name, billing_interval, ios_product_id, android_product_id, rc_package_id, recommended, sort_order) VALUES
    ('plus_weekly', 'plus', 'Plus', 'week', 'nutriq_plus_weekly', 'nutriq_plus:weekly', 'plus_weekly', false, 5),
    ('plus_quarterly', 'plus', 'Plus', 'quarter', 'nutriq_plus_quarterly', 'nutriq_plus:quarterly', 'plus_quarterly', false, 15),
    ('premium_quarterly', 'premium', 'Premium', 'quarter', 'nutriq_premium_quarterly', 'nutriq_premium:quarterly', 'premium_quarterly', true, 35);

-- +goose Down
UPDATE subscriptions SET plan_code = NULL WHERE plan_code IN ('plus_weekly', 'plus_quarterly', 'premium_quarterly');
DELETE FROM subscription_plans WHERE code IN ('plus_weekly', 'plus_quarterly', 'premium_quarterly');
UPDATE subscription_plans SET is_active = true, recommended = (code = 'premium_yearly'), updated_at = now() WHERE code IN ('plus_yearly', 'premium_yearly');
ALTER TABLE subscription_plans DROP CONSTRAINT subscription_plans_billing_interval_check;
ALTER TABLE subscription_plans ADD CONSTRAINT subscription_plans_billing_interval_check CHECK (billing_interval IN ('none', 'month', 'year'));
