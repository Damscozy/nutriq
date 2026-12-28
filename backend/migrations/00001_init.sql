-- +goose Up
-- NutriQ core schema. All user-owned tables cascade on user deletion (NDPA erasure).
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------- Auth & users ----------
CREATE TABLE users (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email                 citext NOT NULL UNIQUE,
    password_hash         text,
    auth_provider         text NOT NULL DEFAULT 'password' CHECK (auth_provider IN ('password', 'google', 'apple')),
    email_verified        boolean NOT NULL DEFAULT false,
    first_name            text NOT NULL,
    onboarding_completed  boolean NOT NULL DEFAULT false,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

-- Reserved for Google / Apple sign-in (ADR-002).
CREATE TABLE user_identities (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider          text NOT NULL CHECK (provider IN ('google', 'apple')),
    provider_subject  text NOT NULL,
    created_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_subject)
);

CREATE TABLE refresh_tokens (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    family_id   uuid NOT NULL,
    token_hash  bytea NOT NULL UNIQUE,
    expires_at  timestamptz NOT NULL,
    rotated_at  timestamptz,
    revoked_at  timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

CREATE TABLE auth_codes (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    purpose      text NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
    code_hash    bytea NOT NULL,
    expires_at   timestamptz NOT NULL,
    attempts     integer NOT NULL DEFAULT 0,
    consumed_at  timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_codes_user_purpose_idx ON auth_codes (user_id, purpose, created_at DESC);

-- ---------- Onboarding, profile, preferences ----------
CREATE TABLE onboarding_states (
    user_id       uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    current_step  integer NOT NULL DEFAULT 1 CHECK (current_step BETWEEN 1 AND 9),
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE profiles (
    user_id                 uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    first_name              text NOT NULL,
    date_of_birth           date,
    gender                  text CHECK (gender IN ('female', 'male', 'other', 'prefer_not_to_say')),
    country_code            text NOT NULL DEFAULT 'NG',
    height_cm               numeric(5, 1),
    weight_kg               numeric(5, 1),
    target_weight_kg        numeric(5, 1),
    unit_system             text NOT NULL DEFAULT 'metric' CHECK (unit_system IN ('metric', 'imperial')),
    goal                    text CHECK (goal IN ('lose_weight', 'gain_weight', 'maintain_weight', 'build_muscle', 'improve_nutrition', 'healthier_habits')),
    diet_type               text CHECK (diet_type IN ('omnivore', 'vegetarian', 'vegan', 'pescatarian', 'flexitarian', 'other')),
    diet_type_other         text,
    activity_level          text CHECK (activity_level IN ('sedentary', 'light', 'moderate', 'active', 'very_active')),
    exercise_days_per_week  smallint CHECK (exercise_days_per_week BETWEEN 0 AND 7),
    wake_time               text,
    sleep_time              text,
    work_routine            text CHECK (work_routine IN ('office_day', 'remote', 'shift_work', 'physical_labour', 'student', 'not_working')),
    meal_frequency          smallint CHECK (meal_frequency IN (3, 4, 5)),
    meal_slots              jsonb NOT NULL DEFAULT '[]'::jsonb,
    budget_amount           numeric(12, 2),
    budget_period           text CHECK (budget_period IN ('daily', 'weekly')),
    currency                text NOT NULL DEFAULT 'NGN',
    timezone                text NOT NULL DEFAULT 'Africa/Lagos',
    language                text NOT NULL DEFAULT 'en-NG',
    theme                   text NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
    hydration_target_ml     integer CHECK (hydration_target_ml BETWEEN 500 AND 6000),
    updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE preferences (
    user_id               uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    favourite_food_ids    uuid[] NOT NULL DEFAULT '{}',
    disliked_food_ids     uuid[] NOT NULL DEFAULT '{}',
    excluded_ingredients  text[] NOT NULL DEFAULT '{}',
    allergies             text[] NOT NULL DEFAULT '{}',
    intolerances          text[] NOT NULL DEFAULT '{}',
    preferred_cuisines    text[] NOT NULL DEFAULT '{}',
    updated_at            timestamptz NOT NULL DEFAULT now()
);

-- ---------- Food catalogue (ADR-004: provenance on every row) ----------
CREATE TABLE foods (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                 text NOT NULL UNIQUE,
    name                 text NOT NULL,
    local_names          text[] NOT NULL DEFAULT '{}',
    category             text NOT NULL,
    country_code         text,
    image_url            text,
    description          text NOT NULL DEFAULT '',
    ingredients          text[] NOT NULL DEFAULT '{}',
    serving_size_g       numeric(7, 1) NOT NULL CHECK (serving_size_g > 0),
    serving_description  text NOT NULL,
    kcal_100g            numeric(7, 1) NOT NULL CHECK (kcal_100g >= 0),
    protein_100g         numeric(6, 1) NOT NULL CHECK (protein_100g >= 0),
    carbs_100g           numeric(6, 1) NOT NULL CHECK (carbs_100g >= 0),
    fat_100g             numeric(6, 1) NOT NULL CHECK (fat_100g >= 0),
    fiber_100g           numeric(6, 1),
    diet_tags            text[] NOT NULL DEFAULT '{}',
    allergens            text[] NOT NULL DEFAULT '{}',
    meal_roles           text[] NOT NULL DEFAULT '{}',
    price_amount         numeric(12, 2),
    price_currency       text,
    price_per_g          numeric(8, 1),
    source_name          text NOT NULL,
    source_reference     text,
    verification_status  text NOT NULL CHECK (verification_status IN ('verified', 'unverified', 'pending_review')),
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX foods_category_idx ON foods (category);
CREATE INDEX foods_name_trgm_idx ON foods USING gin (name gin_trgm_ops);

-- ---------- Meal planning ----------
CREATE TABLE meal_plans (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title            text NOT NULL,
    status           text NOT NULL CHECK (status IN ('draft', 'active', 'archived', 'needs_revalidation')),
    previous_status  text CHECK (previous_status IN ('draft', 'active')),
    period           text NOT NULL CHECK (period IN ('daily', 'weekly', 'monthly')),
    start_date       date NOT NULL,
    end_date         date NOT NULL,
    source           text NOT NULL CHECK (source IN ('ai', 'engine')),
    targets          jsonb NOT NULL,
    validation       jsonb,
    created_at       timestamptz NOT NULL DEFAULT now(),
    activated_at     timestamptz,
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date >= start_date)
);
CREATE INDEX meal_plans_user_idx ON meal_plans (user_id, status);
-- At most one active plan per user (flagged-active plans keep previous_status='active').
CREATE UNIQUE INDEX meal_plans_one_active_idx ON meal_plans (user_id) WHERE status = 'active';

CREATE TABLE meals (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id                uuid NOT NULL REFERENCES meal_plans (id) ON DELETE CASCADE,
    user_id                uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    date                   date NOT NULL,
    slot                   text NOT NULL CHECK (slot IN ('breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner', 'custom')),
    custom_label           text,
    scheduled_time         text NOT NULL,
    name                   text NOT NULL,
    description            text NOT NULL DEFAULT '',
    image_url              text,
    instructions           text[] NOT NULL DEFAULT '{}',
    prep_minutes           integer,
    status                 text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'completed', 'skipped')),
    status_changed_at      timestamptz,
    completed_at           timestamptz,
    review_status          text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'accepted', 'rejected')),
    recommendation_reason  text,
    is_favourite           boolean NOT NULL DEFAULT false,
    created_at             timestamptz NOT NULL DEFAULT now(),
    updated_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meals_plan_idx ON meals (plan_id, date, scheduled_time);
CREATE INDEX meals_user_date_idx ON meals (user_id, date);

CREATE TABLE meal_items (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    meal_id            uuid NOT NULL REFERENCES meals (id) ON DELETE CASCADE,
    food_id            uuid NOT NULL REFERENCES foods (id),
    position           integer NOT NULL DEFAULT 0,
    grams              numeric(7, 1) NOT NULL CHECK (grams > 0),
    household_measure  text
);
CREATE INDEX meal_items_meal_idx ON meal_items (meal_id, position);

-- Idempotency log for offline-queued meal actions (ADR-005).
CREATE TABLE meal_actions (
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    client_id    uuid NOT NULL,
    meal_id      uuid NOT NULL REFERENCES meals (id) ON DELETE CASCADE,
    action       text NOT NULL CHECK (action IN ('complete', 'skip', 'reset')),
    occurred_at  timestamptz NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, client_id)
);

-- ---------- Reminders & devices ----------
CREATE TABLE reminder_settings (
    user_id     uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    settings    jsonb NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devices (
    push_token  text PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    platform    text NOT NULL CHECK (platform IN ('ios', 'android')),
    timezone    text NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_user_idx ON devices (user_id);

-- ---------- Hydration & progress ----------
CREATE TABLE hydration_entries (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    client_id   uuid NOT NULL,
    amount_ml   integer NOT NULL CHECK (amount_ml BETWEEN 10 AND 3000),
    logged_at   timestamptz NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, client_id)
);
CREATE INDEX hydration_entries_user_time_idx ON hydration_entries (user_id, logged_at);

CREATE TABLE weight_entries (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    client_id    uuid NOT NULL,
    weight_kg    numeric(5, 1) NOT NULL CHECK (weight_kg BETWEEN 20 AND 400),
    recorded_at  timestamptz NOT NULL,
    note         text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, client_id)
);
CREATE INDEX weight_entries_user_time_idx ON weight_entries (user_id, recorded_at);

-- ---------- AI assistant ----------
CREATE TABLE conversations (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title       text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversations_user_idx ON conversations (user_id, updated_at DESC);

CREATE TABLE chat_messages (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id  uuid NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    client_id        uuid,
    role             text NOT NULL CHECK (role IN ('user', 'assistant')),
    content          text NOT NULL,
    status           text NOT NULL CHECK (status IN ('complete', 'error')),
    attachments      jsonb,
    reply_to         uuid REFERENCES chat_messages (id) ON DELETE CASCADE,
    created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_conv_idx ON chat_messages (conversation_id, created_at);
CREATE UNIQUE INDEX chat_messages_client_idx ON chat_messages (user_id, client_id) WHERE client_id IS NOT NULL;

-- ---------- Subscriptions ----------
CREATE TABLE subscriptions (
    user_id     uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    tier        text NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'premium')),
    status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired')),
    renews_at   timestamptz,
    provider    text CHECK (provider IN ('app_store', 'play_store')),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS subscriptions, chat_messages, conversations, weight_entries, hydration_entries, devices,
    reminder_settings, meal_actions, meal_items, meals, meal_plans, foods, preferences, profiles, onboarding_states,
    auth_codes, refresh_tokens, user_identities, users CASCADE;
