-- name: ListRegions :many
SELECT * FROM regions ORDER BY sort_order, country_code;

-- name: GetRegion :one
SELECT * FROM regions WHERE country_code = $1;

-- name: UpdateRegion :one
UPDATE regions SET
    name = $2, default_currency = $3, default_language = $4, supported_languages = $5, default_timezone = $6,
    measurement_system = $7, date_format = $8, first_day_of_week = $9, status = $10, food_coverage = $11,
    sort_order = $12, updated_by = $13, updated_at = now()
WHERE country_code = $1
RETURNING *;

-- name: ListCurrencies :many
SELECT * FROM currencies ORDER BY code;

-- name: GetCurrency :one
SELECT * FROM currencies WHERE code = $1;

-- name: SetCurrencyEnabled :one
UPDATE currencies SET enabled = $2, updated_at = now() WHERE code = $1 RETURNING *;

-- name: CountRegionsUsingCurrency :one
SELECT count(*) FROM regions WHERE default_currency = $1 AND status <> 'disabled';

-- name: InsertRegionAudit :exec
INSERT INTO region_audit_log (entity, entity_key, actor_user_id, changes) VALUES ($1, $2, $3, $4);

-- name: ListRegionAudit :many
SELECT * FROM region_audit_log WHERE entity = $1 AND entity_key = $2 ORDER BY created_at DESC LIMIT $3;
