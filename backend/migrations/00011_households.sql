-- +goose Up
-- Phase 11: households (docs/households.md). A household links separate accounts; it never merges profiles.
-- Members see each other's display names and roles only. Allergies and dietary restrictions are visible to the
-- household, and used for shared food checks, only when that member turns on share_food_safety.

CREATE TABLE households (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    created_by  uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- One household per user. The owner manages members and invites; adults can invite; members cannot.
CREATE TABLE household_members (
    household_id       uuid NOT NULL REFERENCES households (id) ON DELETE CASCADE,
    user_id            uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    role               text NOT NULL CHECK (role IN ('owner', 'adult', 'member')),
    display_name       text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 40),
    share_food_safety  boolean NOT NULL DEFAULT false,
    joined_at          timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (household_id, user_id)
);
CREATE UNIQUE INDEX household_one_owner_idx ON household_members (household_id) WHERE role = 'owner';

-- When an owner's membership disappears without a handover (for example the account is deleted), the longest-standing
-- remaining member becomes owner; a household with nobody left is removed.
-- +goose StatementBegin
CREATE FUNCTION household_member_gone() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM household_members WHERE household_id = OLD.household_id) THEN
        DELETE FROM households WHERE id = OLD.household_id;
    ELSIF OLD.role = 'owner' AND NOT EXISTS (
        SELECT 1 FROM household_members WHERE household_id = OLD.household_id AND role = 'owner') THEN
        UPDATE household_members SET role = 'owner', updated_at = now()
        WHERE household_id = OLD.household_id AND user_id = (
            SELECT user_id FROM household_members WHERE household_id = OLD.household_id
            ORDER BY (role = 'adult') DESC, joined_at, user_id LIMIT 1);
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER household_member_gone AFTER DELETE ON household_members
    FOR EACH ROW EXECUTE FUNCTION household_member_gone();

-- Invite codes are shown once; only a SHA-256 hash is stored.
CREATE TABLE household_invites (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    household_id  uuid NOT NULL REFERENCES households (id) ON DELETE CASCADE,
    code_hash     bytea NOT NULL UNIQUE,
    role          text NOT NULL CHECK (role IN ('adult', 'member')),
    created_by    uuid REFERENCES users (id) ON DELETE SET NULL,
    expires_at    timestamptz NOT NULL,
    accepted_by   uuid REFERENCES users (id) ON DELETE SET NULL,
    accepted_at   timestamptz,
    revoked_at    timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX household_invites_household_idx ON household_invites (household_id, created_at DESC);

-- Membership history, visible to the household (no health details).
CREATE TABLE household_events (
    id            bigserial PRIMARY KEY,
    household_id  uuid NOT NULL REFERENCES households (id) ON DELETE CASCADE,
    actor_id      uuid REFERENCES users (id) ON DELETE SET NULL,
    subject_id    uuid REFERENCES users (id) ON DELETE SET NULL,
    action        text NOT NULL CHECK (action IN ('created', 'renamed', 'invite_created', 'invite_revoked', 'joined',
                      'left', 'removed', 'role_changed', 'ownership_transferred', 'sharing_changed')),
    detail        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX household_events_idx ON household_events (household_id, created_at DESC);

-- +goose Down
DROP TRIGGER household_member_gone ON household_members;
DROP FUNCTION household_member_gone();
DROP TABLE household_events, household_invites, household_members, households;
