-- +goose Up
-- Phase 11: personalised food recommendations (docs/recommendation-engine.md). Deterministic rules plus a
-- transparent score; safety filters (allergies, restrictions) always run first through internal/eligibility.

-- 1. Explicit feedback on a suggested food.
CREATE TABLE recommendation_feedback (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    food_id              uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    signal               text NOT NULL CHECK (signal IN ('like', 'dislike', 'not_interested', 'too_expensive',
                             'too_difficult', 'incorrect_portion', 'unavailable_locally', 'eaten_recently',
                             'preferred_alternative')),
    alternative_food_id  uuid REFERENCES foods (id) ON DELETE SET NULL,
    slot                 text CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
    created_at           timestamptz NOT NULL DEFAULT now(),
    CHECK ((signal = 'preferred_alternative') = (alternative_food_id IS NOT NULL))
);
CREATE INDEX recommendation_feedback_user_idx ON recommendation_feedback (user_id, created_at DESC);

-- 2. Preferences inferred from feedback. Users can see, confirm, reject or reset them; rejected ones are ignored.
CREATE TABLE inferred_preferences (
    user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    dimension       text NOT NULL CHECK (dimension IN ('category', 'cuisine')),
    key             text NOT NULL,
    score           numeric(6, 2) NOT NULL DEFAULT 0,
    evidence_count  int NOT NULL DEFAULT 0,
    status          text NOT NULL DEFAULT 'inferred' CHECK (status IN ('inferred', 'confirmed', 'rejected')),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, dimension, key)
);

-- +goose Down
DROP TABLE inferred_preferences, recommendation_feedback;
