-- name: InsertFeedback :one
INSERT INTO feedback (user_id, kind, rating, area, message, food_id, correction, platform, app_version, screen)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
RETURNING *;

-- name: GetFeedback :one
SELECT * FROM feedback WHERE id = $1;

-- name: GetOwnFeedback :one
SELECT * FROM feedback WHERE id = $1 AND user_id = $2;

-- name: ListOwnFeedback :many
SELECT * FROM feedback WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50;

-- name: CountRecentFeedback :one
SELECT count(*) FROM feedback WHERE user_id = $1 AND created_at > now() - interval '1 day';

-- name: ListFeedbackInbox :many
SELECT f.*, (SELECT count(*) FROM feedback_attachments a WHERE a.feedback_id = f.id)::int AS attachment_count,
       fo.name AS food_name
FROM feedback f
LEFT JOIN foods fo ON fo.id = f.food_id
WHERE (sqlc.narg(status)::text IS NULL OR f.status = sqlc.narg(status))
  AND (sqlc.narg(kind)::text IS NULL OR f.kind = sqlc.narg(kind))
  AND (sqlc.narg(food_id)::uuid IS NULL OR f.food_id = sqlc.narg(food_id))
  AND (sqlc.narg(before)::timestamptz IS NULL OR f.created_at < sqlc.narg(before))
ORDER BY f.created_at DESC
LIMIT sqlc.arg(lim);

-- name: FeedbackSummary :many
SELECT kind, status, count(*)::bigint AS n FROM feedback GROUP BY kind, status;

-- name: AverageRating :one
SELECT coalesce(avg(rating), 0)::float8 AS avg, count(rating)::bigint AS n FROM feedback
WHERE kind = 'rating' AND created_at > now() - interval '90 days';

-- name: UpdateFeedbackTriage :one
UPDATE feedback SET status = $2, priority = $3, resolution_note = $4, resolved_by = $5, resolved_at = $6, updated_at = now()
WHERE id = $1
RETURNING *;

-- name: InsertFeedbackEvent :exec
INSERT INTO feedback_events (feedback_id, actor_user_id, changes) VALUES ($1, $2, $3);

-- name: ListFeedbackEvents :many
SELECT * FROM feedback_events WHERE feedback_id = $1 ORDER BY created_at;

-- name: InsertFeedbackAttachment :one
INSERT INTO feedback_attachments (feedback_id, content_type, size_bytes, width, height, data)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id, feedback_id, content_type, size_bytes, width, height, created_at;

-- name: CountFeedbackAttachments :one
SELECT count(*) FROM feedback_attachments WHERE feedback_id = $1;

-- name: ListFeedbackAttachments :many
SELECT id, feedback_id, content_type, size_bytes, width, height, created_at FROM feedback_attachments
WHERE feedback_id = $1 ORDER BY created_at;

-- name: GetFeedbackAttachment :one
SELECT * FROM feedback_attachments WHERE id = $1 AND feedback_id = $2;

-- name: FoodExists :one
SELECT EXISTS (SELECT 1 FROM foods WHERE id = $1 AND status <> 'archived');
