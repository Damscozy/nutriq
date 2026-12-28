-- +goose Up
-- Messages staff send from the dashboard: push notifications and newsletters (docs/messages.md).

-- 1. What a person agreed to receive. No row means they were never asked, which counts as no.
CREATE TABLE message_preferences (
    user_id            uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    news_push          boolean NOT NULL DEFAULT false,
    news_email         boolean NOT NULL DEFAULT false,
    -- In the unsubscribe link of every newsletter. It can only turn newsletters off.
    unsubscribe_token  uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    updated_at         timestamptz NOT NULL DEFAULT now()
);

-- 2. One row per message. The dashboard picks the id, so pressing Send twice cannot send it twice.
CREATE TABLE messages (
    id           uuid PRIMARY KEY,
    channel      text NOT NULL CHECK (channel IN ('push', 'email')),
    -- news goes to people who agreed to it. service is about using the app itself, and goes to every phone.
    kind         text NOT NULL CHECK (kind IN ('news', 'service')),
    status       text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'cancelled')),
    content      jsonb NOT NULL,
    audience     jsonb NOT NULL,
    created_by   uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    finished_at  timestamptz,
    CHECK (channel = 'push' OR kind = 'news')
);
CREATE INDEX messages_created_idx ON messages (created_at DESC);

-- 3. One row per phone or address, so a restart carries on where it stopped.
CREATE TABLE message_deliveries (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id  uuid NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    push_token  text, -- empty for email: the address is read when it is sent
    -- accepted: Expo has the notification, but not yet the answer from Firebase or Apple.
    status      text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'accepted', 'sent', 'failed', 'skipped')),
    attempts    integer NOT NULL DEFAULT 0,
    ticket_id   text,
    error       text,
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX message_deliveries_message_idx ON message_deliveries (message_id, status);
CREATE INDEX message_deliveries_user_idx ON message_deliveries (user_id);
CREATE INDEX message_deliveries_open_idx ON message_deliveries (status, updated_at) WHERE status IN ('queued', 'sending', 'accepted');

-- Who a message would go to: one row per phone for push, one per person for email.
-- +goose StatementBegin
CREATE FUNCTION message_recipients(p_channel text, p_kind text, p_tiers text[], p_countries text[])
RETURNS TABLE (user_id uuid, push_token text) LANGUAGE sql STABLE AS $$
    SELECT u.id, d.push_token
    FROM users u
    LEFT JOIN message_preferences mp ON mp.user_id = u.id
    LEFT JOIN devices d ON d.user_id = u.id AND p_channel = 'push'
    LEFT JOIN profiles p ON p.user_id = u.id
    LEFT JOIN subscriptions s ON s.user_id = u.id
    WHERE u.status = 'active'
      AND CASE p_channel WHEN 'push' THEN d.push_token IS NOT NULL AND (p_kind = 'service' OR mp.news_push)
                         ELSE u.email_verified AND mp.news_email END
      AND (cardinality(p_countries) = 0 OR p.country_code = ANY (p_countries))
      AND (cardinality(p_tiers) = 0 OR (CASE WHEN s.tier IS NULL OR s.status IN ('expired', 'revoked') OR (s.expires_at <= now()
           AND coalesce(s.grace_period_expires_at, '-infinity') <= now()) THEN 'free' ELSE s.tier END) = ANY (p_tiers))
$$;
-- +goose StatementEnd

ALTER TABLE admin_audit_log DROP CONSTRAINT admin_audit_log_entity_check;
ALTER TABLE admin_audit_log ADD CONSTRAINT admin_audit_log_entity_check CHECK (entity IN ('user', 'plan', 'plan_feature', 'price_change', 'webhook', 'message'));

-- +goose Down
DELETE FROM admin_audit_log WHERE entity = 'message';
ALTER TABLE admin_audit_log DROP CONSTRAINT admin_audit_log_entity_check;
ALTER TABLE admin_audit_log ADD CONSTRAINT admin_audit_log_entity_check CHECK (entity IN ('user', 'plan', 'plan_feature', 'price_change', 'webhook'));
DROP FUNCTION message_recipients;
DROP TABLE message_deliveries, messages, message_preferences;
