-- name: ListFeatureFlags :many
SELECT * FROM feature_flags ORDER BY key;

-- name: GetFeatureFlag :one
SELECT * FROM feature_flags WHERE key = $1;

-- name: InsertFeatureFlag :one
INSERT INTO feature_flags (key, description, enabled, environments, countries, tiers, rollout_percentage,
                           allow_user_ids, deny_user_ids, created_by, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
RETURNING *;

-- name: UpdateFeatureFlag :one
UPDATE feature_flags SET description = $2, enabled = $3, environments = $4, countries = $5, tiers = $6,
    rollout_percentage = $7, allow_user_ids = $8, deny_user_ids = $9, updated_by = $10, updated_at = now()
WHERE key = $1
RETURNING *;

-- name: ListExperiments :many
SELECT * FROM experiments ORDER BY created_at DESC;

-- name: ListLiveExperiments :many
SELECT * FROM experiments WHERE status <> 'draft' ORDER BY key;

-- name: GetExperimentByKey :one
SELECT * FROM experiments WHERE key = $1;

-- name: GetExperimentByKeyForUpdate :one
SELECT * FROM experiments WHERE key = $1 FOR UPDATE;

-- name: InsertExperiment :one
INSERT INTO experiments (key, name, hypothesis, variants, allocation_percentage, environments, countries, tiers,
                         primary_metric, guardrail_metrics, created_by, updated_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
RETURNING *;

-- name: UpdateExperiment :one
UPDATE experiments SET name = $2, hypothesis = $3, variants = $4, allocation_percentage = $5, environments = $6,
    countries = $7, tiers = $8, primary_metric = $9, guardrail_metrics = $10, status = $11, winning_variant = $12,
    started_at = $13, ended_at = $14, updated_by = $15, updated_at = now()
WHERE id = $1
RETURNING *;

-- name: GetExperimentAssignment :one
SELECT variant FROM experiment_assignments WHERE experiment_id = $1 AND user_id = $2;

-- name: InsertExperimentAssignment :one
-- Concurrent first evaluations agree: the first insert wins and both read it back.
WITH ins AS (
    INSERT INTO experiment_assignments (experiment_id, user_id, variant) VALUES ($1, $2, $3)
    ON CONFLICT (experiment_id, user_id) DO NOTHING
    RETURNING variant
)
SELECT variant FROM ins
UNION ALL
SELECT ea.variant FROM experiment_assignments ea WHERE ea.experiment_id = $1 AND ea.user_id = $2
LIMIT 1;

-- name: RecordExposure :exec
INSERT INTO experiment_exposures (experiment_id, user_id, variant) VALUES ($1, $2, $3)
ON CONFLICT (experiment_id, user_id) DO UPDATE SET last_exposed_at = now(),
    exposure_count = experiment_exposures.exposure_count + 1;

-- name: RecordConversion :execrows
INSERT INTO experiment_conversions (experiment_id, user_id, variant, metric, value, idempotency_key)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (experiment_id, user_id, idempotency_key) DO NOTHING;

-- name: ExperimentVariantCounts :many
SELECT a.variant,
       count(*)::bigint AS assigned,
       count(e.user_id)::bigint AS exposed
FROM experiment_assignments a
LEFT JOIN experiment_exposures e ON e.experiment_id = a.experiment_id AND e.user_id = a.user_id
WHERE a.experiment_id = $1
GROUP BY a.variant
ORDER BY a.variant;

-- name: ExperimentMetricResults :many
-- Only conversions from exposed users count (intention-to-treat on exposure).
SELECT c.variant, c.metric,
       count(DISTINCT c.user_id)::bigint AS converted_users,
       coalesce(sum(c.value), 0)::float8 AS total_value
FROM experiment_conversions c
JOIN experiment_exposures e ON e.experiment_id = c.experiment_id AND e.user_id = c.user_id
WHERE c.experiment_id = $1
GROUP BY c.variant, c.metric
ORDER BY c.metric, c.variant;

-- name: InsertFlagAudit :exec
INSERT INTO flag_audit_log (entity, entity_key, action, actor_user_id, changes) VALUES ($1, $2, $3, $4, $5);

-- name: ListFlagAudit :many
SELECT * FROM flag_audit_log WHERE entity = $1 AND entity_key = $2 ORDER BY created_at DESC LIMIT $3;
