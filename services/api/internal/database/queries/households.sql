-- name: CreateHousehold :one
INSERT INTO households (name, created_by) VALUES ($1, $2) RETURNING *;

-- name: GetHousehold :one
SELECT * FROM households WHERE id = $1;

-- name: RenameHousehold :exec
UPDATE households SET name = $2, updated_at = now() WHERE id = $1;

-- name: DeleteHousehold :exec
DELETE FROM households WHERE id = $1;

-- name: GetMembership :one
SELECT * FROM household_members WHERE user_id = $1;

-- name: GetMembershipForUpdate :one
SELECT * FROM household_members WHERE user_id = $1 FOR UPDATE;

-- name: AddHouseholdMember :one
INSERT INTO household_members (household_id, user_id, role, display_name) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: ListHouseholdMembers :many
SELECT * FROM household_members WHERE household_id = $1 ORDER BY joined_at, user_id;

-- name: CountHouseholdMembers :one
SELECT count(*) FROM household_members WHERE household_id = $1;

-- name: SetMemberRole :exec
UPDATE household_members SET role = $3, updated_at = now() WHERE household_id = $1 AND user_id = $2;

-- name: UpdateMemberSelf :one
UPDATE household_members SET display_name = $2, share_food_safety = $3, updated_at = now()
WHERE user_id = $1 RETURNING *;

-- name: RemoveHouseholdMember :execrows
DELETE FROM household_members WHERE household_id = $1 AND user_id = $2;

-- name: CreateHouseholdInvite :one
INSERT INTO household_invites (household_id, code_hash, role, created_by, expires_at)
VALUES ($1, $2, $3, $4, $5) RETURNING *;

-- name: ListHouseholdInvites :many
SELECT * FROM household_invites
WHERE household_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
ORDER BY created_at DESC;

-- name: CountOpenHouseholdInvites :one
SELECT count(*) FROM household_invites
WHERE household_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now();

-- name: RevokeHouseholdInvite :execrows
UPDATE household_invites SET revoked_at = now()
WHERE id = $1 AND household_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL;

-- name: RevokeHouseholdInvitesBy :exec
UPDATE household_invites SET revoked_at = now()
WHERE household_id = $1 AND created_by = $2 AND accepted_at IS NULL AND revoked_at IS NULL;

-- name: GetInviteByHashForUpdate :one
SELECT * FROM household_invites WHERE code_hash = $1 FOR UPDATE;

-- name: AcceptHouseholdInvite :exec
UPDATE household_invites SET accepted_by = $2, accepted_at = now() WHERE id = $1;

-- name: InsertHouseholdEvent :exec
INSERT INTO household_events (household_id, actor_id, subject_id, action, detail) VALUES ($1, $2, $3, $4, $5);

-- name: ListHouseholdEvents :many
SELECT * FROM household_events WHERE household_id = $1 ORDER BY created_at DESC, id DESC LIMIT 50;

-- name: GetUserFullName :one
SELECT full_name FROM users WHERE id = $1;
