-- +goose Up
-- Phase 11: feature flags and A/B experiments (docs/feature-flags.md, docs/experimentation.md).
-- Assignment is deterministic (hash of key and user id), so it is stable without storing anything for flags.
-- Experiment assignments are stored on first evaluation so results stay correct if weights change later.

CREATE TABLE feature_flags (
    key                 text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_.]{1,62}$'),
    description         text NOT NULL DEFAULT '',
    -- Global kill switch: false turns the flag off for everyone, whatever the targeting says.
    enabled             boolean NOT NULL DEFAULT false,
    -- Empty means every environment / country / tier.
    environments        text[] NOT NULL DEFAULT '{}',
    countries           text[] NOT NULL DEFAULT '{}',
    tiers               text[] NOT NULL DEFAULT '{}',
    rollout_percentage  smallint NOT NULL DEFAULT 0 CHECK (rollout_percentage BETWEEN 0 AND 100),
    -- Explicit user targeting wins over percentage (deny wins over allow).
    allow_user_ids      uuid[] NOT NULL DEFAULT '{}',
    deny_user_ids       uuid[] NOT NULL DEFAULT '{}',
    created_by          uuid REFERENCES users (id) ON DELETE SET NULL,
    updated_by          uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE experiments (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    key                    text NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_.]{1,62}$'),
    name                   text NOT NULL,
    hypothesis             text NOT NULL DEFAULT '',
    status                 text NOT NULL DEFAULT 'draft'
                           CHECK (status IN ('draft', 'running', 'paused', 'completed', 'rolled_back')),
    -- [{"key":"control","weight":50},{"key":"treatment","weight":50}]; a "control" variant is required.
    variants               jsonb NOT NULL,
    -- Share of eligible users enrolled (the rest see control and are not counted).
    allocation_percentage  smallint NOT NULL DEFAULT 100 CHECK (allocation_percentage BETWEEN 0 AND 100),
    environments           text[] NOT NULL DEFAULT '{}',
    countries              text[] NOT NULL DEFAULT '{}',
    tiers                  text[] NOT NULL DEFAULT '{}',
    primary_metric         text NOT NULL CHECK (primary_metric ~ '^[a-z][a-z0-9_]{1,62}$'),
    guardrail_metrics      text[] NOT NULL DEFAULT '{}',
    winning_variant        text,
    started_at             timestamptz,
    ended_at               timestamptz,
    created_by             uuid REFERENCES users (id) ON DELETE SET NULL,
    updated_by             uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at             timestamptz NOT NULL DEFAULT now(),
    updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE experiment_assignments (
    experiment_id  uuid NOT NULL REFERENCES experiments (id) ON DELETE CASCADE,
    user_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    variant        text NOT NULL,
    assigned_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (experiment_id, user_id)
);
CREATE INDEX experiment_assignments_variant_idx ON experiment_assignments (experiment_id, variant);

-- One row per enrolled user who actually saw the experience.
CREATE TABLE experiment_exposures (
    experiment_id      uuid NOT NULL REFERENCES experiments (id) ON DELETE CASCADE,
    user_id            uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    variant            text NOT NULL,
    first_exposed_at   timestamptz NOT NULL DEFAULT now(),
    last_exposed_at    timestamptz NOT NULL DEFAULT now(),
    exposure_count     int NOT NULL DEFAULT 1,
    PRIMARY KEY (experiment_id, user_id)
);

-- Conversions name a metric from the experiment's primary or guardrail metrics. Values are counts or business
-- measures, never health data. idempotency_key makes client retries safe.
CREATE TABLE experiment_conversions (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    experiment_id    uuid NOT NULL REFERENCES experiments (id) ON DELETE CASCADE,
    user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    variant          text NOT NULL,
    metric           text NOT NULL,
    value            numeric(14, 4) NOT NULL DEFAULT 1,
    idempotency_key  text NOT NULL,
    occurred_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (experiment_id, user_id, idempotency_key)
);
CREATE INDEX experiment_conversions_metric_idx ON experiment_conversions (experiment_id, metric, variant);

CREATE TABLE flag_audit_log (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    entity         text NOT NULL CHECK (entity IN ('flag', 'experiment')),
    entity_key     text NOT NULL,
    action         text NOT NULL,
    actor_user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
    changes        jsonb NOT NULL DEFAULT '{}',
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX flag_audit_log_entity_idx ON flag_audit_log (entity, entity_key, created_at DESC);

-- +goose Down
DROP TABLE flag_audit_log, experiment_conversions, experiment_exposures, experiment_assignments, experiments, feature_flags;
