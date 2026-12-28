-- +goose Up
-- Phase 11: user feedback and food corrections (docs/user-feedback.md). A food correction is a report for the
-- catalogue team; it never changes catalogue data by itself. Changes go through the existing audited admin
-- catalogue endpoints and review (ADR-007).

CREATE TABLE feedback (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind             text NOT NULL CHECK (kind IN ('rating', 'comment', 'issue', 'feature_request', 'food_correction')),
    rating           smallint CHECK (rating BETWEEN 1 AND 5),
    area             text NOT NULL DEFAULT 'general' CHECK (area IN ('general', 'onboarding', 'meal_plans', 'foods',
                         'tracking', 'hydration', 'progress', 'assistant', 'subscriptions', 'notifications', 'account')),
    message          text NOT NULL DEFAULT '' CHECK (char_length(message) <= 2000),
    food_id          uuid REFERENCES foods (id) ON DELETE SET NULL,
    -- food_correction only: { field, suggested_value, source }. Free text from the user; never applied automatically.
    correction       jsonb,
    platform         text CHECK (platform IN ('ios', 'android', 'web')),
    app_version      text,
    screen           text,
    status           text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'resolved', 'dismissed')),
    priority         text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
    resolution_note  text CHECK (char_length(resolution_note) <= 2000),
    resolved_by      uuid REFERENCES users (id) ON DELETE SET NULL,
    resolved_at      timestamptz,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'rating') = (rating IS NOT NULL)),
    CHECK ((kind = 'food_correction') = (correction IS NOT NULL))
);
CREATE INDEX feedback_inbox_idx ON feedback (status, created_at DESC);
CREATE INDEX feedback_user_idx ON feedback (user_id, created_at DESC);
CREATE INDEX feedback_food_idx ON feedback (food_id) WHERE food_id IS NOT NULL;

-- Screenshots are re-encoded on upload, which strips metadata such as location.
CREATE TABLE feedback_attachments (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    feedback_id   uuid NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
    content_type  text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg')),
    size_bytes    int NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 3145728),
    width         int NOT NULL,
    height        int NOT NULL,
    data          bytea NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_attachments_feedback_idx ON feedback_attachments (feedback_id);

-- Every triage change, with the actor.
CREATE TABLE feedback_events (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    feedback_id    uuid NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
    actor_user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
    changes        jsonb NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_events_feedback_idx ON feedback_events (feedback_id, created_at);

-- +goose Down
DROP TABLE feedback_events, feedback_attachments, feedback;
