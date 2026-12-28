-- name: ListSubscriptionTiers :many
SELECT * FROM subscription_tiers ORDER BY rank;

-- name: ListSubscriptionEntitlements :many
SELECT * FROM subscription_entitlements ORDER BY sort_order, code;

-- name: ListTierEntitlements :many
SELECT * FROM subscription_tier_entitlements ORDER BY tier, entitlement;

-- name: ListActiveSubscriptionPlans :many
SELECT * FROM subscription_plans WHERE is_active ORDER BY sort_order, code;

-- name: ListAllSubscriptionPlans :many
SELECT * FROM subscription_plans ORDER BY sort_order, code;

-- name: GetSubscriptionForUpdate :one
SELECT * FROM subscriptions WHERE user_id = $1 FOR UPDATE;

-- name: UpdateSubscriptionState :one
UPDATE subscriptions SET
    tier = sqlc.arg(tier),
    status = sqlc.arg(status),
    renews_at = sqlc.narg(renews_at),
    provider = sqlc.narg(provider),
    billing_provider = sqlc.narg(billing_provider),
    plan_code = sqlc.narg(plan_code),
    product_id = sqlc.narg(product_id),
    period_type = sqlc.narg(period_type),
    will_renew = sqlc.arg(will_renew),
    started_at = sqlc.narg(started_at),
    expires_at = sqlc.narg(expires_at),
    grace_period_expires_at = sqlc.narg(grace_period_expires_at),
    cancelled_at = sqlc.narg(cancelled_at),
    billing_issue_at = sqlc.narg(billing_issue_at),
    refunded_at = sqlc.narg(refunded_at),
    environment = sqlc.narg(environment),
    original_transaction_id = sqlc.narg(original_transaction_id),
    management_url = sqlc.narg(management_url),
    last_event_at = sqlc.narg(last_event_at),
    last_synced_at = sqlc.narg(last_synced_at),
    updated_at = now()
WHERE user_id = sqlc.arg(user_id)
RETURNING *;

-- name: UpsertProviderCustomer :exec
INSERT INTO subscription_provider_customers (user_id, provider, provider_customer_id)
VALUES ($1, $2, $3)
ON CONFLICT (provider, provider_customer_id) DO UPDATE SET updated_at = now()
WHERE subscription_provider_customers.user_id = EXCLUDED.user_id;

-- name: GetProviderCustomerUser :one
SELECT user_id FROM subscription_provider_customers WHERE provider = $1 AND provider_customer_id = $2;

-- name: UsersExist :many
SELECT id FROM users WHERE id = ANY(sqlc.arg(ids)::uuid[]);

-- name: InsertSubscriptionTransaction :exec
INSERT INTO subscription_transactions (user_id, provider, provider_transaction_id, original_transaction_id, product_id,
    transaction_type, store, environment, currency, amount_minor, purchased_at, expires_at, status, metadata)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
ON CONFLICT (provider, provider_transaction_id, transaction_type) DO NOTHING;

-- name: MarkTransactionsRefunded :exec
UPDATE subscription_transactions SET status = 'refunded'
WHERE provider = $1 AND provider_transaction_id = $2 AND transaction_type <> 'refund';

-- name: InsertWebhookEvent :one
INSERT INTO subscription_webhook_events (provider, event_id, event_type, app_user_id, event_at, payload)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (provider, event_id) DO NOTHING
RETURNING *;

-- name: GetWebhookEventByEventID :one
SELECT * FROM subscription_webhook_events WHERE provider = $1 AND event_id = $2;

-- name: ClaimWebhookEvent :one
UPDATE subscription_webhook_events SET attempts = attempts + 1
WHERE id = $1 AND processing_status IN ('pending', 'failed')
RETURNING *;

-- name: FinishWebhookEvent :exec
UPDATE subscription_webhook_events
SET processing_status = $2, error_message = sqlc.narg(error_message), processed_at = now()
WHERE id = $1;

-- name: ListRetryableWebhookEvents :many
SELECT id FROM subscription_webhook_events
WHERE processing_status IN ('pending', 'failed') AND attempts < sqlc.arg(max_attempts)
  AND received_at < now() - make_interval(secs => sqlc.arg(min_age_seconds)::int)
ORDER BY received_at
LIMIT sqlc.arg(lim);

-- name: GetWebhookEvent :one
SELECT * FROM subscription_webhook_events WHERE id = $1;

-- name: InsertSubscriptionHistory :exec
INSERT INTO subscription_history (user_id, event_type, source, previous_tier, new_tier, previous_status, new_status,
    plan_code, effective_at, webhook_event_id, metadata)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11);

-- name: ListSubscriptionHistory :many
SELECT * FROM subscription_history
WHERE user_id = sqlc.arg(user_id)
  AND (sqlc.narg(before)::timestamptz IS NULL OR created_at < sqlc.narg(before))
ORDER BY created_at DESC
LIMIT sqlc.arg(lim);

-- name: ListSubscriptionTransactions :many
SELECT * FROM subscription_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50;

-- name: CountUserChatMessagesSince :one
SELECT count(*)::int FROM chat_messages WHERE user_id = $1 AND role = 'user' AND created_at > $2;
