-- +goose Up
-- Phase 11: product analytics (docs/product-analytics.md). Business analytics only: events carry no health,
-- diet, allergy, weight or free-text data, and are keyed by a pseudonymous subject id, not the user id.

-- 1. One pseudonymous subject per user. Deleting the user deletes the subject and, by cascade, every event.
--    opted_out stops collection; existing events are deleted when a user opts out.
CREATE TABLE analytics_subjects (
    subject_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    opted_out    boolean NOT NULL DEFAULT false,
    first_seen_at timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

-- 2. Raw events. country_code and tier are captured server-side at ingestion. client_event_id makes retries safe.
CREATE TABLE analytics_events (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subject_id       uuid NOT NULL REFERENCES analytics_subjects (subject_id) ON DELETE CASCADE,
    client_event_id  uuid NOT NULL,
    event_name       text NOT NULL CHECK (event_name ~ '^[a-z][a-z0-9_]{1,62}$'),
    properties       jsonb NOT NULL DEFAULT '{}',
    platform         text NOT NULL CHECK (platform IN ('ios', 'android', 'web', 'server')),
    app_version      text,
    country_code     text,
    tier             text,
    occurred_at      timestamptz NOT NULL,
    received_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (subject_id, client_event_id)
);
CREATE INDEX analytics_events_name_time_idx ON analytics_events (event_name, occurred_at);
CREATE INDEX analytics_events_subject_time_idx ON analytics_events (subject_id, occurred_at);
CREATE INDEX analytics_events_time_idx ON analytics_events (occurred_at);

-- 3. Aggregation table: one row per subject per active day (UTC). Feeds DAU/WAU/MAU and retention cheaply.
CREATE TABLE analytics_daily_active (
    day           date NOT NULL,
    subject_id    uuid NOT NULL REFERENCES analytics_subjects (subject_id) ON DELETE CASCADE,
    country_code  text,
    tier          text,
    event_count   int NOT NULL DEFAULT 1,
    PRIMARY KEY (day, subject_id)
);
CREATE INDEX analytics_daily_active_subject_idx ON analytics_daily_active (subject_id, day);

-- 4. Read-only analytics role.
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin', 'nutrition_data_manager', 'analyst'));

-- +goose Down
UPDATE users SET role = 'user' WHERE role = 'analyst';
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin', 'nutrition_data_manager'));
DROP TABLE analytics_daily_active, analytics_events, analytics_subjects;
