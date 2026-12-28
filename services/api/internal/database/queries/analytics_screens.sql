-- name: ScreenStats :many
-- Visits are split where nothing was opened for 30 minutes. A visit that may still be going on has no last screen yet.
WITH moves AS (
    SELECT subject_id, occurred_at, properties ->> 'screen' AS screen,
           lag(occurred_at) OVER (PARTITION BY subject_id ORDER BY occurred_at, id) AS before_at, id
    FROM analytics_events
    WHERE event_name IN ('screen_viewed', 'app_left') AND occurred_at >= sqlc.arg(from_ts) AND occurred_at < sqlc.arg(to_ts)
), numbered AS (
    SELECT *, count(*) FILTER (WHERE before_at IS NULL OR occurred_at - before_at > interval '30 minutes')
               OVER (PARTITION BY subject_id ORDER BY occurred_at, id) AS visit
    FROM moves
), views AS (
    SELECT subject_id, visit, screen,
           lag(screen) OVER w AS previous, lead(screen) OVER w AS following,
           max(occurred_at) OVER (PARTITION BY subject_id, visit) AS ended_at
    FROM numbered WHERE screen IS NOT NULL
    WINDOW w AS (PARTITION BY subject_id, visit ORDER BY occurred_at, id)
)
SELECT screen::text AS screen,
       count(DISTINCT subject_id)::bigint AS people,
       -- Coming back to the app shows the same screen again, which is not a new view.
       count(*) FILTER (WHERE previous IS DISTINCT FROM screen)::bigint AS views,
       count(DISTINCT (subject_id, visit)) FILTER (WHERE ended_at < sqlc.arg(ended_before)::timestamptz)::bigint AS visits,
       count(*) FILTER (WHERE following IS NULL AND ended_at < sqlc.arg(ended_before)::timestamptz)::bigint AS exits
FROM views GROUP BY screen ORDER BY people DESC, views DESC, screen;

-- name: ScreensNow :many
-- The screen each person has open: their latest move reached the server a moment ago, and they have not left since.
SELECT screen::text AS screen, count(*)::bigint AS people FROM (
    SELECT DISTINCT ON (subject_id) event_name, properties ->> 'screen' AS screen
    FROM analytics_events
    WHERE event_name IN ('screen_viewed', 'app_left') AND occurred_at >= sqlc.arg(since)::timestamptz - interval '1 day'
      AND received_at >= sqlc.arg(since)::timestamptz
    ORDER BY subject_id, occurred_at DESC, id DESC
) latest
WHERE event_name = 'screen_viewed' AND screen IS NOT NULL
GROUP BY screen ORDER BY people DESC, screen;

-- name: OnboardingReach :many
-- The furthest onboarding step each person opened. Step 0 stands for finishing.
SELECT step::int AS step, count(*)::bigint AS people FROM (
    SELECT subject_id, CASE WHEN bool_or(event_name = 'onboarding_completed') THEN 0
                            ELSE max((properties ->> 'step')::int) END AS step
    FROM analytics_events
    WHERE event_name IN ('screen_viewed', 'onboarding_completed')
      AND (event_name = 'onboarding_completed' OR (properties ->> 'screen' = 'onboarding' AND properties ? 'step'))
      AND occurred_at >= sqlc.arg(from_ts) AND occurred_at < sqlc.arg(to_ts)
    GROUP BY subject_id
) reached GROUP BY step ORDER BY step;

-- name: AccountSteps :one
-- How far the accounts created in this period got. Read from the accounts themselves, so it needs no usage events.
SELECT count(*)::bigint AS created,
       count(*) FILTER (WHERE u.email_verified)::bigint AS verified,
       count(*) FILTER (WHERE u.email_verified AND u.onboarding_completed)::bigint AS onboarded,
       count(*) FILTER (WHERE u.email_verified AND u.onboarding_completed
           AND EXISTS (SELECT 1 FROM meal_plans p WHERE p.user_id = u.id))::bigint AS planned
FROM users u WHERE u.created_at >= sqlc.arg(from_ts) AND u.created_at < sqlc.arg(to_ts);
