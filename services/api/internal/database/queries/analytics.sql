-- name: GetAnalyticsSubject :one
SELECT * FROM analytics_subjects WHERE user_id = $1;

-- name: EnsureAnalyticsSubject :one
INSERT INTO analytics_subjects (user_id) VALUES ($1)
ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
RETURNING *;

-- name: SetAnalyticsOptOut :one
UPDATE analytics_subjects SET opted_out = $2, updated_at = now() WHERE user_id = $1 RETURNING *;

-- name: DeleteSubjectEvents :exec
DELETE FROM analytics_events WHERE subject_id = $1;

-- name: DeleteSubjectDailyActive :exec
DELETE FROM analytics_daily_active WHERE subject_id = $1;

-- name: MarkSubjectSeen :exec
UPDATE analytics_subjects SET first_seen_at = $2 WHERE subject_id = $1 AND (first_seen_at IS NULL OR first_seen_at > $2);

-- name: InsertAnalyticsEvents :many
-- Returns when each stored event happened. Events that were already stored are left out. An empty app_version stands for none.
INSERT INTO analytics_events (subject_id, client_event_id, event_name, properties, platform, app_version, country_code, tier, occurred_at)
SELECT sqlc.arg(subject_id), e.id, e.name, e.properties::jsonb, e.platform, nullif(e.app_version, ''),
       sqlc.narg(country_code), sqlc.narg(tier), e.occurred_at
FROM (SELECT unnest(sqlc.arg(ids)::uuid[]) AS id, unnest(sqlc.arg(names)::text[]) AS name,
             unnest(sqlc.arg(properties)::text[]) AS properties, unnest(sqlc.arg(platforms)::text[]) AS platform,
             unnest(sqlc.arg(app_versions)::text[]) AS app_version, unnest(sqlc.arg(occurred_at)::timestamptz[]) AS occurred_at) e
ON CONFLICT (subject_id, client_event_id) DO NOTHING
RETURNING occurred_at;

-- name: UpsertDailyActive :exec
INSERT INTO analytics_daily_active (day, subject_id, country_code, tier, event_count)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (day, subject_id) DO UPDATE SET event_count = analytics_daily_active.event_count + EXCLUDED.event_count,
    country_code = EXCLUDED.country_code, tier = EXCLUDED.tier;

-- name: DailyActiveSeries :many
SELECT day, count(*)::bigint AS users FROM analytics_daily_active
WHERE day BETWEEN sqlc.arg(from_day)::date AND sqlc.arg(to_day)::date
GROUP BY day ORDER BY day;

-- name: DistinctActiveBetween :one
SELECT count(*)::bigint FROM (
    SELECT DISTINCT subject_id FROM analytics_daily_active WHERE day BETWEEN sqlc.arg(from_day)::date AND sqlc.arg(to_day)::date
) active;

-- name: ActiveByCountry :many
SELECT coalesce(country_code, 'unknown')::text AS country_code, count(*)::bigint AS users FROM (
    SELECT DISTINCT country_code, subject_id FROM analytics_daily_active
    WHERE day BETWEEN sqlc.arg(from_day)::date AND sqlc.arg(to_day)::date
) active
GROUP BY 1 ORDER BY 2 DESC;

-- name: EventCounts :many
-- Counts per person first: that is several times faster than count(DISTINCT), which sorts every event.
SELECT event_name, sum(n)::bigint AS events, count(*)::bigint AS users FROM (
    SELECT event_name, subject_id, count(*) AS n FROM analytics_events
    WHERE occurred_at >= sqlc.arg(from_ts) AND occurred_at < sqlc.arg(to_ts)
    GROUP BY event_name, subject_id
) per_person
GROUP BY event_name ORDER BY events DESC;

-- name: FirstOccurrences :many
-- First time each subject did an event in the window, optionally not before a per-funnel lower bound.
SELECT subject_id, min(occurred_at)::timestamptz AS first_at
FROM analytics_events
WHERE event_name = sqlc.arg(event_name) AND occurred_at >= sqlc.arg(from_ts) AND occurred_at < sqlc.arg(to_ts)
GROUP BY subject_id;

-- name: EventTimesForSubjects :many
SELECT subject_id, occurred_at FROM analytics_events
WHERE event_name = sqlc.arg(event_name) AND occurred_at >= sqlc.arg(from_ts) AND occurred_at < sqlc.arg(to_ts)
  AND subject_id = ANY(sqlc.arg(subject_ids)::uuid[])
ORDER BY subject_id, occurred_at;

-- name: CohortRetention :many
-- Weekly cohorts by first active week; retained = active in week N after the cohort week.
WITH firsts AS (
    SELECT subject_id, date_trunc('week', min(day))::date AS cohort_week
    FROM analytics_daily_active GROUP BY subject_id
)
SELECT f.cohort_week::date AS cohort_week,
       ((date_trunc('week', d.day)::date - f.cohort_week) / 7)::int AS week_offset,
       count(DISTINCT d.subject_id)::bigint AS users
FROM firsts f
JOIN analytics_daily_active d ON d.subject_id = f.subject_id
WHERE f.cohort_week >= sqlc.arg(from_week)::date
GROUP BY 1, 2
ORDER BY 1, 2;

-- name: SubscriptionMovement :many
-- Paid starts and churn from the subscription audit trail (Phase 12), counted per day.
SELECT date_trunc('day', effective_at)::date AS day,
       count(*) FILTER (WHERE coalesce(previous_tier, 'free') = 'free' AND new_tier <> 'free')::bigint AS paid_starts,
       count(*) FILTER (WHERE coalesce(previous_tier, 'free') <> 'free' AND new_tier = 'free')::bigint AS churned
FROM subscription_history
WHERE effective_at >= sqlc.arg(from_ts) AND effective_at < sqlc.arg(to_ts)
GROUP BY 1 ORDER BY 1;

-- name: PaidSubscribersNow :one
SELECT count(*)::bigint FROM subscriptions
WHERE tier <> 'free' AND status IN ('active', 'trialing', 'cancelled', 'grace_period', 'billing_issue')
  AND (expires_at IS NULL OR expires_at > now());

-- name: SignupsBetween :one
SELECT count(*)::bigint FROM users WHERE created_at >= sqlc.arg(from_ts) AND created_at < sqlc.arg(to_ts);

-- name: DeleteEventsBefore :execrows
DELETE FROM analytics_events WHERE occurred_at < $1;

-- name: DeleteDailyActiveBefore :execrows
DELETE FROM analytics_daily_active WHERE day < $1;
