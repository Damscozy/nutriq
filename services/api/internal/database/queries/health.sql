-- name: AddHealthMinutes :batchexec
INSERT INTO health_minutes AS h (kind, name, minute, calls, failures, refused, total_ms, max_ms, last_ok_at, last_failure_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (kind, name, minute) DO UPDATE SET calls = h.calls + EXCLUDED.calls, failures = h.failures + EXCLUDED.failures,
    refused = h.refused + EXCLUDED.refused, total_ms = h.total_ms + EXCLUDED.total_ms, max_ms = greatest(h.max_ms, EXCLUDED.max_ms),
    last_ok_at = greatest(h.last_ok_at, EXCLUDED.last_ok_at), last_failure_at = greatest(h.last_failure_at, EXCLUDED.last_failure_at);

-- name: AddHealthFailures :batchexec
INSERT INTO health_failures (kind, name, reason, request_id, at) VALUES ($1, $2, $3, $4, $5);

-- name: HealthTotals :many
SELECT kind, name, sum(calls)::bigint AS calls, sum(failures)::bigint AS failures, sum(refused)::bigint AS refused,
       sum(total_ms)::bigint AS total_ms, max(max_ms)::int AS max_ms,
       -- The epoch stands for never.
       coalesce(max(last_ok_at), 'epoch')::timestamptz AS last_ok_at, coalesce(max(last_failure_at), 'epoch')::timestamptz AS last_failure_at
FROM health_minutes WHERE minute >= $1
GROUP BY kind, name;

-- name: RecentHealthFailures :many
SELECT kind, name, reason, request_id, at FROM health_failures WHERE at >= $1 ORDER BY at DESC, id DESC LIMIT 50;

-- name: DeleteHealthBefore :execrows
WITH f AS (DELETE FROM health_failures WHERE at < $1)
DELETE FROM health_minutes WHERE minute < $1;
