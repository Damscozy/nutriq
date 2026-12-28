-- name: InsertAdminAudit :exec
INSERT INTO admin_audit_log (entity, entity_key, action, actor_user_id, changes) VALUES ($1, $2, $3, $4, $5);

-- name: ListAudit :many
-- Every audit table in one list, newest first.
SELECT a.area::text AS area, a.entity_key::text AS entity_key, a.label::text AS label, a.action::text AS action,
       a.changes::jsonb AS changes, a.created_at::timestamptz AS created_at, u.email AS actor_email
FROM (
    SELECT entity AS area, entity_key, entity_key AS label, action, actor_user_id, changes, created_at FROM admin_audit_log
    UNION ALL
    SELECT entity, entity_key, entity_key, action, actor_user_id, changes, created_at FROM flag_audit_log
    UNION ALL
    SELECT entity, entity_key, entity_key, 'updated', actor_user_id, changes, created_at FROM region_audit_log
    UNION ALL
    SELECT 'food', l.food_id::text, f.name, l.action, l.actor_user_id, l.changes, l.created_at
    FROM food_audit_log l JOIN foods f ON f.id = l.food_id
    UNION ALL
    SELECT 'feedback', e.feedback_id::text, e.feedback_id::text, 'triaged', e.actor_user_id, e.changes, e.created_at FROM feedback_events e
) a
LEFT JOIN users u ON u.id = a.actor_user_id
WHERE (sqlc.narg(area)::text IS NULL OR a.area = sqlc.narg(area))
  AND (sqlc.narg(entity_key)::text IS NULL OR a.entity_key = sqlc.narg(entity_key))
  AND (sqlc.narg(before)::timestamptz IS NULL OR a.created_at < sqlc.narg(before))
ORDER BY a.created_at DESC
LIMIT sqlc.arg(lim);

-- name: AdminListUsers :many
SELECT u.id, u.email::text AS email, u.full_name, u.role, u.status, u.email_verified, u.auth_provider, u.onboarding_completed, u.created_at, u.temp_password_expires_at,
       coalesce(p.country_code, '')::text AS country_code,
       (CASE WHEN s.tier IS NULL OR s.status IN ('expired', 'revoked') OR (s.expires_at <= now()
             AND coalesce(s.grace_period_expires_at, '-infinity') <= now()) THEN 'free' ELSE s.tier END)::text AS tier,
       coalesce(s.status, 'active')::text AS subscription_status
FROM users u
LEFT JOIN profiles p ON p.user_id = u.id
LEFT JOIN subscriptions s ON s.user_id = u.id
WHERE (sqlc.narg(search)::text IS NULL OR u.email::text ILIKE sqlc.narg(search) OR u.full_name ILIKE sqlc.narg(search))
  AND (sqlc.narg(role)::text IS NULL OR u.role = sqlc.narg(role))
  AND (sqlc.narg(status)::text IS NULL OR u.status = sqlc.narg(status))
  AND (sqlc.narg(paid)::boolean IS NULL OR sqlc.narg(paid) = (s.tier IS NOT NULL AND s.tier <> 'free' AND s.status NOT IN ('expired', 'revoked')
       AND (s.expires_at IS NULL OR s.expires_at > now() OR coalesce(s.grace_period_expires_at, '-infinity') > now())))
  AND (sqlc.narg(before)::timestamptz IS NULL OR (u.created_at, u.id) < (sqlc.narg(before)::timestamptz, sqlc.narg(before_id)::uuid))
ORDER BY u.created_at DESC, u.id DESC
LIMIT sqlc.arg(lim);

-- name: AdminLockAdmins :many
-- Locks every admin row, so two admins cannot remove each other at the same moment.
SELECT id FROM users WHERE role = 'admin' ORDER BY id FOR UPDATE;

-- name: AdminUpdateUserAccess :one
UPDATE users SET role = $2, status = $3, updated_at = now() WHERE id = $1 RETURNING *;

-- name: LastSessionAt :one
SELECT max(created_at)::timestamptz AS last_at FROM refresh_tokens WHERE user_id = $1 HAVING count(*) > 0;

-- name: AdminUserTotals :one
SELECT count(*)::bigint AS total,
       count(*) FILTER (WHERE created_at > now() - interval '7 days')::bigint AS last_7_days,
       count(*) FILTER (WHERE created_at > now() - interval '14 days' AND created_at <= now() - interval '7 days')::bigint AS previous_7_days,
       count(*) FILTER (WHERE onboarding_completed)::bigint AS onboarded,
       count(*) FILTER (WHERE status = 'suspended')::bigint AS suspended
FROM users;

-- name: AdminSignupsByDay :many
SELECT d.day::date AS day, count(u.id)::bigint AS signups
FROM generate_series(current_date - (sqlc.arg(days)::int - 1), current_date, interval '1 day') AS d(day)
LEFT JOIN users u ON u.created_at >= d.day AND u.created_at < d.day + interval '1 day'
GROUP BY d.day ORDER BY d.day;

-- name: SubscriberBreakdown :many
-- People with paid access now. Sandbox (practice) subscriptions are kept apart from real ones.
SELECT coalesce(plan_code, 'unknown')::text AS plan_code, tier, status, coalesce(environment, 'production')::text AS environment,
       (coalesce(period_type, '') = 'trial')::boolean AS is_trial, count(*)::bigint AS users
FROM subscriptions
WHERE tier <> 'free' AND status NOT IN ('expired', 'revoked')
  AND (expires_at IS NULL OR expires_at > now() OR grace_period_expires_at > now())
GROUP BY 1, 2, 3, 4, 5 ORDER BY users DESC;

-- name: RevenueByCurrency :many
SELECT coalesce(environment, 'production')::text AS environment, currency::text AS currency, coalesce(store, 'other')::text AS store,
       count(*) FILTER (WHERE transaction_type <> 'refund' AND amount_minor > 0)::bigint AS payments,
       coalesce(sum(amount_minor) FILTER (WHERE transaction_type NOT IN ('refund', 'refund_reversed') AND status = 'completed'), 0)::bigint AS net_minor,
       coalesce(sum(amount_minor) FILTER (WHERE transaction_type NOT IN ('refund', 'refund_reversed') AND status = 'refunded'), 0)::bigint AS refunded_minor
FROM subscription_transactions
WHERE currency IS NOT NULL AND coalesce(purchased_at, created_at) >= sqlc.arg(from_ts)::timestamptz AND coalesce(purchased_at, created_at) < sqlc.arg(to_ts)::timestamptz
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- name: AdminRecentTransactions :many
SELECT t.id, t.user_id, u.email::text AS email, t.product_id, t.transaction_type, t.store, t.environment, t.currency, t.amount_minor,
       t.status, coalesce(t.purchased_at, t.created_at)::timestamptz AS at
FROM subscription_transactions t JOIN users u ON u.id = t.user_id
WHERE (sqlc.narg(user_id)::uuid IS NULL OR t.user_id = sqlc.narg(user_id))
ORDER BY coalesce(t.purchased_at, t.created_at) DESC LIMIT sqlc.arg(lim);

-- name: WebhookStatusCounts :many
SELECT processing_status, count(*)::bigint AS events, max(received_at)::timestamptz AS last_at
FROM subscription_webhook_events WHERE received_at > now() - interval '30 days' GROUP BY 1 ORDER BY 1;

-- name: AdminListWebhookEvents :many
SELECT id, event_type, processing_status, attempts, error_message, received_at
FROM subscription_webhook_events
WHERE (sqlc.narg(status)::text IS NULL OR processing_status = sqlc.narg(status))
ORDER BY received_at DESC LIMIT sqlc.arg(lim);

-- name: CountOpenFeedback :one
SELECT count(*)::bigint FROM feedback WHERE status IN ('new', 'in_review');

-- name: GetSubscriptionPlanForUpdate :one
SELECT * FROM subscription_plans WHERE code = $1 FOR UPDATE;

-- name: ClearRecommendedPlan :exec
UPDATE subscription_plans SET recommended = false, updated_at = now() WHERE recommended AND code <> $1;

-- name: UpdateSubscriptionPlan :one
UPDATE subscription_plans SET name = $2, is_active = $3, recommended = $4, sort_order = $5, updated_at = now() WHERE code = $1 RETURNING *;

-- name: GetSubscriptionFeature :one
SELECT * FROM subscription_entitlements WHERE code = $1;

-- name: UpdateSubscriptionFeature :one
UPDATE subscription_entitlements SET name = $2, description = $3, available = $4 WHERE code = $1 RETURNING *;

-- name: GetTierFeature :one
SELECT * FROM subscription_tier_entitlements WHERE tier = $1 AND entitlement = $2;

-- name: UpsertTierFeature :exec
INSERT INTO subscription_tier_entitlements (tier, entitlement, daily_limit) VALUES ($1, $2, $3)
ON CONFLICT (tier, entitlement) DO UPDATE SET daily_limit = EXCLUDED.daily_limit;

-- name: DeleteTierFeature :exec
DELETE FROM subscription_tier_entitlements WHERE tier = $1 AND entitlement = $2;

-- name: InsertPriceChange :one
INSERT INTO price_changes (store, reason, items, options, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *;

-- name: GetPriceChange :one
SELECT * FROM price_changes WHERE id = $1;

-- name: GetPriceChangeForUpdate :one
SELECT * FROM price_changes WHERE id = $1 FOR UPDATE;

-- name: ListPriceChanges :many
SELECT * FROM price_changes ORDER BY created_at DESC LIMIT $1;

-- name: OpenPriceChange :one
SELECT * FROM price_changes WHERE status IN ('preparing', 'ready', 'blocked', 'applying') ORDER BY created_at DESC LIMIT 1;

-- name: UpdatePriceChange :one
UPDATE price_changes SET status = $2, rc_plan_id = $3, review = $4, review_hash = $5, error_message = $6, applied_by = $7,
    applied_at = $8, updated_at = now()
WHERE id = $1 RETURNING *;
