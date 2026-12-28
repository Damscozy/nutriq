-- +goose Up
-- Phase 2: authentication, onboarding and the personal nutrition profile.
-- Design notes (docs/database-design.md):
--   * One-row-per-user facts (personal info, goals, activity, meal routine, budget) stay as columns on `profiles`
--     (the brief's user_profiles / user_nutrition_goals / user_activity_profiles / user_meal_preferences /
--     user_food_budgets). Splitting 1:1 data across five tables adds joins without adding integrity.
--   * Many-per-user facts get their own tables: allergies, dietary restrictions, food preferences, consents,
--     body measurements (history), profile change log.
--   * Allergies and dietary restrictions are separate tables and are never merged.

-- ---------- users ----------
ALTER TABLE users ADD COLUMN full_name text;
UPDATE users SET full_name = first_name;
ALTER TABLE users ALTER COLUMN full_name SET NOT NULL;
ALTER TABLE users ADD COLUMN status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'deactivated'));
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;
UPDATE users SET email_verified_at = updated_at WHERE email_verified;

-- ---------- external identities (Google; Apple reserved) ----------
ALTER TABLE user_identities RENAME TO user_auth_identities;
ALTER TABLE user_auth_identities ADD COLUMN email citext;
CREATE INDEX user_auth_identities_user_idx ON user_auth_identities (user_id);

-- Terms of Service / Privacy Policy acceptance records (one row per acceptance, never updated).
CREATE TABLE user_consents (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    document     text NOT NULL CHECK (document IN ('terms', 'privacy')),
    version      text NOT NULL,
    source       text NOT NULL CHECK (source IN ('register', 'google', 'settings')),
    accepted_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_consents_user_idx ON user_consents (user_id, document, accepted_at DESC);

-- Password reset: long random tokens, stored hashed, short-lived and single use.
CREATE TABLE password_reset_tokens (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash  bytea NOT NULL UNIQUE,
    expires_at  timestamptz NOT NULL,
    used_at     timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_reset_tokens_user_idx ON password_reset_tokens (user_id);

-- ---------- onboarding progress ----------
ALTER TABLE onboarding_states RENAME TO onboarding_progress;
ALTER TABLE onboarding_progress ADD COLUMN completed_steps smallint[] NOT NULL DEFAULT '{}';

-- ---------- profile ----------
ALTER TABLE profiles RENAME COLUMN gender TO biological_sex;
ALTER TABLE profiles DROP CONSTRAINT profiles_gender_check;
UPDATE profiles SET biological_sex = 'prefer_not_to_say' WHERE biological_sex = 'other';
ALTER TABLE profiles ADD CONSTRAINT profiles_biological_sex_check
    CHECK (biological_sex IN ('female', 'male', 'prefer_not_to_say'));

ALTER TABLE profiles ADD COLUMN region text;
ALTER TABLE profiles ADD COLUMN weight_unit text NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg', 'lb'));
ALTER TABLE profiles ADD COLUMN height_unit text NOT NULL DEFAULT 'cm' CHECK (height_unit IN ('cm', 'ft_in'));
UPDATE profiles SET weight_unit = 'lb', height_unit = 'ft_in' WHERE unit_system = 'imperial';
ALTER TABLE profiles DROP COLUMN unit_system;

ALTER TABLE profiles ADD COLUMN secondary_goals text[] NOT NULL DEFAULT '{}';
ALTER TABLE profiles ADD COLUMN goal_description text;
ALTER TABLE profiles ADD COLUMN food_preference_notes text;
-- 'unknown' until the user answers: an empty allergy list never means allergy-free.
ALTER TABLE profiles ADD COLUMN allergy_status text NOT NULL DEFAULT 'unknown'
    CHECK (allergy_status IN ('unknown', 'none_known', 'has_allergies'));
-- Per-meal preferences, e.g. {"breakfast":"light","lunch":"regular","dinner":"light","snacks":"one"}.
ALTER TABLE profiles ADD COLUMN meal_preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE profiles DROP CONSTRAINT profiles_meal_frequency_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_meal_frequency_check CHECK (meal_frequency IN (2, 3, 4, 5));
ALTER TABLE profiles DROP CONSTRAINT profiles_budget_period_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_budget_period_check CHECK (budget_period IN ('daily', 'weekly', 'monthly'));
-- A range stores min..max; a custom amount stores only budget_amount.
ALTER TABLE profiles ADD COLUMN budget_min_amount numeric(12, 2);
ALTER TABLE profiles ADD CONSTRAINT profiles_budget_range_check
    CHECK (budget_min_amount IS NULL OR (budget_amount IS NOT NULL AND budget_min_amount <= budget_amount));

ALTER TABLE profiles ADD COLUMN onboarding_completed_at timestamptz;
UPDATE profiles p SET onboarding_completed_at = u.updated_at FROM users u WHERE u.id = p.user_id AND u.onboarding_completed;
ALTER TABLE profiles ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
UPDATE profiles SET created_at = updated_at;

-- ---------- dietary restrictions (NOT allergies) ----------
CREATE TABLE user_dietary_restrictions (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    restriction  text NOT NULL CHECK (restriction IN
        ('vegetarian', 'vegan', 'pescatarian', 'halal', 'gluten_free', 'dairy_free', 'low_sodium', 'other')),
    details      text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, restriction),
    CHECK (restriction <> 'other' OR details IS NOT NULL)
);
INSERT INTO user_dietary_restrictions (user_id, restriction)
SELECT user_id, diet_type FROM profiles WHERE diet_type IN ('vegetarian', 'vegan', 'pescatarian');
INSERT INTO user_dietary_restrictions (user_id, restriction, details)
SELECT user_id, 'other', diet_type_other FROM profiles WHERE diet_type = 'other' AND diet_type_other IS NOT NULL;
ALTER TABLE profiles DROP COLUMN diet_type, DROP COLUMN diet_type_other;

-- ---------- allergies (structured, high priority) ----------
CREATE TABLE user_allergies (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    allergen     text NOT NULL CHECK (allergen IN
        ('peanut', 'tree_nut', 'milk', 'egg', 'fish', 'shellfish', 'soy', 'wheat', 'custom')),
    custom_name  text,
    severity     text NOT NULL DEFAULT 'unknown' CHECK (severity IN ('unknown', 'mild', 'moderate', 'severe')),
    notes        text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CHECK ((allergen = 'custom') = (custom_name IS NOT NULL))
);
CREATE UNIQUE INDEX user_allergies_unique_idx ON user_allergies (user_id, allergen, lower(COALESCE(custom_name, '')));

INSERT INTO user_allergies (user_id, allergen, custom_name)
SELECT DISTINCT p.user_id,
    CASE a WHEN 'peanut' THEN 'peanut' WHEN 'peanuts' THEN 'peanut' WHEN 'groundnut' THEN 'peanut'
           WHEN 'tree_nut' THEN 'tree_nut' WHEN 'milk' THEN 'milk' WHEN 'egg' THEN 'egg' WHEN 'eggs' THEN 'egg'
           WHEN 'fish' THEN 'fish' WHEN 'shellfish' THEN 'shellfish' WHEN 'soy' THEN 'soy'
           WHEN 'wheat' THEN 'wheat' WHEN 'wheat_gluten' THEN 'wheat' ELSE 'custom' END,
    CASE WHEN a IN ('peanut', 'peanuts', 'groundnut', 'tree_nut', 'milk', 'egg', 'eggs', 'fish', 'shellfish', 'soy',
                    'wheat', 'wheat_gluten') THEN NULL ELSE a END
FROM preferences p, unnest(p.allergies) AS a
ON CONFLICT DO NOTHING;
UPDATE profiles p SET allergy_status = 'has_allergies'
WHERE EXISTS (SELECT 1 FROM user_allergies a WHERE a.user_id = p.user_id);

-- ---------- food preferences ----------
CREATE TABLE user_food_preferences (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    preference_type  text NOT NULL CHECK (preference_type IN ('category', 'cuisine')),
    value            text NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, preference_type, value)
);
INSERT INTO user_food_preferences (user_id, preference_type, value)
SELECT DISTINCT user_id, 'cuisine', c FROM preferences, unnest(preferred_cuisines) AS c
ON CONFLICT DO NOTHING;
ALTER TABLE preferences DROP COLUMN allergies, DROP COLUMN preferred_cuisines;

-- ---------- body measurement history ----------
ALTER TABLE weight_entries RENAME TO body_measurements;
ALTER TABLE body_measurements ADD COLUMN height_cm numeric(5, 1) CHECK (height_cm BETWEEN 50 AND 272);
ALTER TABLE body_measurements ADD COLUMN target_weight_kg numeric(5, 1) CHECK (target_weight_kg BETWEEN 20 AND 400);
ALTER TABLE body_measurements ADD COLUMN source text NOT NULL DEFAULT 'log'
    CHECK (source IN ('log', 'onboarding', 'profile'));

-- ---------- profile change log (section + field names only; never values) ----------
CREATE TABLE profile_change_log (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    section     text NOT NULL,
    fields      text[] NOT NULL DEFAULT '{}',
    source      text NOT NULL CHECK (source IN ('onboarding', 'profile', 'assistant')),
    changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX profile_change_log_user_idx ON profile_change_log (user_id, changed_at DESC);

-- +goose Down
DROP TABLE profile_change_log;

ALTER TABLE body_measurements DROP COLUMN source, DROP COLUMN target_weight_kg, DROP COLUMN height_cm;
ALTER TABLE body_measurements RENAME TO weight_entries;

ALTER TABLE preferences ADD COLUMN allergies text[] NOT NULL DEFAULT '{}';
ALTER TABLE preferences ADD COLUMN preferred_cuisines text[] NOT NULL DEFAULT '{}';
UPDATE preferences p SET preferred_cuisines = COALESCE((SELECT array_agg(value) FROM user_food_preferences f
    WHERE f.user_id = p.user_id AND f.preference_type = 'cuisine'), '{}');
UPDATE preferences p SET allergies = COALESCE((SELECT array_agg(COALESCE(custom_name, allergen)) FROM user_allergies a
    WHERE a.user_id = p.user_id), '{}');
DROP TABLE user_food_preferences;
DROP TABLE user_allergies;

ALTER TABLE profiles ADD COLUMN diet_type text CHECK (diet_type IN ('omnivore', 'vegetarian', 'vegan', 'pescatarian', 'flexitarian', 'other'));
ALTER TABLE profiles ADD COLUMN diet_type_other text;
UPDATE profiles p SET diet_type = r.restriction FROM user_dietary_restrictions r
WHERE r.user_id = p.user_id AND r.restriction IN ('vegetarian', 'vegan', 'pescatarian');
DROP TABLE user_dietary_restrictions;

ALTER TABLE profiles DROP COLUMN created_at, DROP COLUMN onboarding_completed_at;
ALTER TABLE profiles DROP CONSTRAINT profiles_budget_range_check;
ALTER TABLE profiles DROP COLUMN budget_min_amount;
UPDATE profiles SET budget_period = NULL, budget_amount = NULL WHERE budget_period = 'monthly';
ALTER TABLE profiles DROP CONSTRAINT profiles_budget_period_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_budget_period_check CHECK (budget_period IN ('daily', 'weekly'));
UPDATE profiles SET meal_frequency = NULL WHERE meal_frequency = 2;
ALTER TABLE profiles DROP CONSTRAINT profiles_meal_frequency_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_meal_frequency_check CHECK (meal_frequency IN (3, 4, 5));
ALTER TABLE profiles DROP COLUMN meal_preferences, DROP COLUMN allergy_status, DROP COLUMN food_preference_notes,
    DROP COLUMN goal_description, DROP COLUMN secondary_goals;
ALTER TABLE profiles ADD COLUMN unit_system text NOT NULL DEFAULT 'metric' CHECK (unit_system IN ('metric', 'imperial'));
UPDATE profiles SET unit_system = 'imperial' WHERE weight_unit = 'lb';
ALTER TABLE profiles DROP COLUMN height_unit, DROP COLUMN weight_unit, DROP COLUMN region;
ALTER TABLE profiles DROP CONSTRAINT profiles_biological_sex_check;
ALTER TABLE profiles RENAME COLUMN biological_sex TO gender;
ALTER TABLE profiles ADD CONSTRAINT profiles_gender_check CHECK (gender IN ('female', 'male', 'other', 'prefer_not_to_say'));

ALTER TABLE onboarding_progress DROP COLUMN completed_steps;
ALTER TABLE onboarding_progress RENAME TO onboarding_states;

DROP TABLE password_reset_tokens;
DROP TABLE user_consents;
DROP INDEX user_auth_identities_user_idx;
ALTER TABLE user_auth_identities DROP COLUMN email;
ALTER TABLE user_auth_identities RENAME TO user_identities;

ALTER TABLE users DROP COLUMN email_verified_at, DROP COLUMN status, DROP COLUMN full_name;
