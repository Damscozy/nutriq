-- name: CreateConversation :one
INSERT INTO conversations (user_id, title) VALUES ($1, $2) RETURNING *;

-- name: GetConversation :one
SELECT * FROM conversations WHERE id = $1 AND user_id = $2;

-- name: ListConversations :many
SELECT c.*, coalesce((
    SELECT left(m.content, 120) FROM chat_messages m
    WHERE m.conversation_id = c.id AND m.status = 'complete'
    ORDER BY m.created_at DESC LIMIT 1
), '')::text AS last_message_preview
FROM conversations c
WHERE c.user_id = $1
ORDER BY c.updated_at DESC
LIMIT 100;

-- name: DeleteConversation :execrows
DELETE FROM conversations WHERE id = $1 AND user_id = $2;

-- name: TouchConversation :exec
UPDATE conversations SET updated_at = now() WHERE id = $1;

-- name: RenameConversation :exec
UPDATE conversations SET title = $3, updated_at = now() WHERE id = $1 AND user_id = $2;

-- name: CreateChatMessage :one
INSERT INTO chat_messages (conversation_id, user_id, client_id, role, content, status, attachments, reply_to)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING *;

-- name: GetChatMessageByClientID :one
SELECT * FROM chat_messages WHERE user_id = $1 AND client_id = $2;

-- name: GetReplyTo :one
SELECT * FROM chat_messages WHERE reply_to = $1 ORDER BY created_at DESC LIMIT 1;

-- name: DeleteChatMessage :exec
DELETE FROM chat_messages WHERE id = $1 AND user_id = $2;

-- name: ListChatMessages :many
SELECT * FROM (
    SELECT * FROM chat_messages
    WHERE conversation_id = sqlc.arg('conversation_id') AND user_id = sqlc.arg('user_id')
      AND (sqlc.narg('before')::timestamptz IS NULL OR created_at < sqlc.narg('before')::timestamptz)
    ORDER BY created_at DESC
    LIMIT sqlc.arg('lim')::int
) recent ORDER BY created_at ASC;
