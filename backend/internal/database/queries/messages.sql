-- name: GetMessagePreferences :one
SELECT * FROM message_preferences WHERE user_id = $1;

-- name: PutMessagePreferences :one
INSERT INTO message_preferences (user_id, news_push, news_email) VALUES ($1, $2, $3)
ON CONFLICT (user_id) DO UPDATE SET news_push = EXCLUDED.news_push, news_email = EXCLUDED.news_email, updated_at = now()
RETURNING *;

-- name: UnsubscribeEmail :execrows
UPDATE message_preferences SET news_email = false, updated_at = now() WHERE unsubscribe_token = $1;

-- name: CountMessageRecipients :one
SELECT count(DISTINCT r.user_id) AS people, count(r.push_token) AS phones
FROM message_recipients(sqlc.arg(channel)::text, sqlc.arg(kind)::text, sqlc.arg(tiers)::text[], sqlc.arg(countries)::text[]) r;

-- name: InsertMessage :execrows
INSERT INTO messages (id, channel, kind, content, audience, created_by) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING;

-- name: QueueMessage :execrows
INSERT INTO message_deliveries (message_id, user_id, push_token)
SELECT sqlc.arg(message_id)::uuid, r.user_id, r.push_token
FROM message_recipients(sqlc.arg(channel)::text, sqlc.arg(kind)::text, sqlc.arg(tiers)::text[], sqlc.arg(countries)::text[]) r;

-- name: ListMessages :many
SELECT sqlc.embed(m), u.email AS sender
FROM messages m LEFT JOIN users u ON u.id = m.created_by
WHERE (sqlc.narg(id)::uuid IS NULL OR m.id = sqlc.narg(id))
  AND (sqlc.narg(before)::timestamptz IS NULL OR m.created_at < sqlc.narg(before))
ORDER BY m.created_at DESC
LIMIT sqlc.arg(lim);

-- name: CountDeliveries :many
SELECT message_id, status, coalesce(error, '')::text AS error, count(*) AS total
FROM message_deliveries WHERE message_id = ANY (sqlc.arg(ids)::uuid[])
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- name: CancelMessage :execrows
UPDATE messages SET status = 'cancelled', finished_at = now() WHERE id = $1 AND status = 'sending';

-- name: SkipQueued :exec
-- Whatever is still waiting for a message that was cancelled.
UPDATE message_deliveries SET status = 'skipped', error = 'cancelled', updated_at = now()
WHERE status = 'queued' AND message_id IN (SELECT id FROM messages WHERE status = 'cancelled');

-- name: ListDevices :many
SELECT * FROM devices WHERE user_id = $1;

-- name: DeleteDeviceToken :exec
DELETE FROM devices WHERE push_token = $1;

-- name: MessageWork :one
-- What the sender has to do. Cheap, because it runs every few seconds.
SELECT (EXISTS (SELECT 1 FROM messages WHERE status = 'sending')
        OR EXISTS (SELECT 1 FROM message_deliveries WHERE status IN ('queued', 'sending')))::boolean AS sending,
       EXISTS (SELECT 1 FROM message_deliveries WHERE status = 'accepted' AND updated_at < now() - interval '15 minutes')::boolean AS receipts;

-- name: RequeueInterrupted :exec
-- The server stopped in the middle. Sending these again is safe: see messages.Sender.
UPDATE message_deliveries SET status = 'queued', updated_at = now() WHERE status = 'sending' AND updated_at < now() - interval '5 minutes';

-- name: ClaimDeliveries :many
-- Takes the next ones and checks again that each person still wants them: they may have changed their mind or signed out.
WITH claimed AS (
    UPDATE message_deliveries SET status = 'sending', attempts = attempts + 1, updated_at = now()
    WHERE id IN (SELECT d.id FROM message_deliveries d JOIN messages m ON m.id = d.message_id
                 WHERE d.status = 'queued' AND m.status = 'sending' AND m.channel = sqlc.arg(channel)
                 ORDER BY d.updated_at LIMIT sqlc.arg(lim) FOR UPDATE OF d SKIP LOCKED)
    RETURNING id, message_id, user_id, push_token, attempts
)
SELECT c.id, c.message_id, c.push_token, c.attempts, m.kind, m.content, u.email::text AS email,
       coalesce(p.unsubscribe_token, '00000000-0000-0000-0000-000000000000')::uuid AS unsubscribe_token,
       (u.status = 'active' AND CASE m.channel
            WHEN 'push' THEN dv.push_token IS NOT NULL AND (m.kind = 'service' OR coalesce(p.news_push, false))
            ELSE u.email_verified AND coalesce(p.news_email, false) END)::boolean AS wanted
FROM claimed c
JOIN messages m ON m.id = c.message_id
JOIN users u ON u.id = c.user_id
LEFT JOIN message_preferences p ON p.user_id = c.user_id
LEFT JOIN devices dv ON dv.push_token = c.push_token AND dv.user_id = c.user_id;

-- name: SaveDelivery :batchexec
UPDATE message_deliveries SET status = sqlc.arg(status), ticket_id = sqlc.narg(ticket_id), error = sqlc.narg(error), updated_at = now()
WHERE id = sqlc.arg(id);

-- name: AwaitingReceipt :many
-- Expo keeps an answer for a day.
SELECT id, ticket_id::text AS ticket_id, push_token::text AS push_token, updated_at FROM message_deliveries
WHERE status = 'accepted' AND updated_at < now() - interval '15 minutes'
ORDER BY updated_at LIMIT 300;

-- name: FinishMessages :exec
UPDATE messages m SET status = 'sent', finished_at = now()
WHERE m.status = 'sending' AND NOT EXISTS (SELECT 1 FROM message_deliveries d WHERE d.message_id = m.id AND d.status IN ('queued', 'sending'));
