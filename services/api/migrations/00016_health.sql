-- +goose Up
-- Live health (docs/admin-dashboard.md): how the API's endpoints and the outside services it calls are doing. Counted
-- per minute by route pattern or service name. Never holds a user, an address with ids, a query or a body.
CREATE TABLE health_minutes (
    kind             text NOT NULL CHECK (kind IN ('endpoint', 'provider')),
    name             text NOT NULL,
    minute           timestamptz NOT NULL,
    calls            int NOT NULL,
    failures         int NOT NULL,
    refused          int NOT NULL,
    total_ms         bigint NOT NULL,
    max_ms           int NOT NULL,
    last_ok_at       timestamptz,
    last_failure_at  timestamptz,
    PRIMARY KEY (kind, name, minute)
);
CREATE INDEX health_minutes_minute_idx ON health_minutes (minute);

CREATE TABLE health_failures (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind        text NOT NULL CHECK (kind IN ('endpoint', 'provider')),
    name        text NOT NULL,
    reason      text NOT NULL,
    request_id  text,
    at          timestamptz NOT NULL
);
CREATE INDEX health_failures_at_idx ON health_failures (at);

-- +goose Down
DROP TABLE health_failures;
DROP TABLE health_minutes;
