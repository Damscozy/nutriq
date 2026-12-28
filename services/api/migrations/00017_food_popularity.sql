-- +goose Up
-- How many people ate or accepted each food in the last 90 days. Counting it reads every recent meal, so a background
-- job does that every few hours and searches read the result here.
CREATE TABLE food_popularity (
    food_id       uuid PRIMARY KEY REFERENCES foods (id) ON DELETE CASCADE,
    users         int NOT NULL,
    refreshed_at  timestamptz NOT NULL DEFAULT now()
);

-- The dashboard's Screens page reads only these events, newest first.
CREATE INDEX analytics_events_received_idx ON analytics_events (received_at) WHERE event_name IN ('screen_viewed', 'app_left');

-- +goose Down
DROP INDEX analytics_events_received_idx;
DROP TABLE food_popularity;
