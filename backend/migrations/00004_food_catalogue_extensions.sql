-- +goose Up
-- Phase 3, full brief: translations, a configurable category tree, favourites, background imports, the
-- five-state verification model, more nutrients and richer allergen / dietary-attribute records (ADR-007).

-- 1. Verification: verified | estimated | unverified | incomplete | rejected.
--    pending_review (Phase 1-3a) splits into "estimated" (recipe estimates) and "unverified" (measured data whose
--    fit for the food still needs review). "incomplete" is food-level only (core nutrients missing). "rejected"
--    values stay visible to administrators but are never used in calculations.
ALTER TABLE food_nutrients DROP CONSTRAINT food_nutrients_verification_status_check,
    DROP CONSTRAINT food_nutrients_check;
UPDATE food_nutrients SET verification_status = CASE WHEN basis = 'estimated' THEN 'estimated' ELSE 'unverified' END
WHERE verification_status = 'pending_review';
ALTER TABLE food_nutrients
    ADD CONSTRAINT food_nutrients_verification_status_check
        CHECK (verification_status IN ('verified', 'estimated', 'unverified', 'rejected')),
    -- An estimate is labelled as such and can never become a verified measurement.
    ADD CONSTRAINT food_nutrients_estimate_check
        CHECK ((basis = 'estimated') = (verification_status = 'estimated') OR verification_status = 'rejected'),
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE food_serving_sizes DROP CONSTRAINT food_serving_sizes_verification_status_check;
UPDATE food_serving_sizes SET verification_status = CASE WHEN basis = 'estimated' THEN 'estimated' ELSE 'unverified' END
WHERE verification_status = 'pending_review';
ALTER TABLE food_serving_sizes
    ADD CONSTRAINT food_serving_sizes_verification_status_check
        CHECK (verification_status IN ('verified', 'estimated', 'unverified', 'rejected')),
    ADD CONSTRAINT food_serving_sizes_estimate_check
        CHECK ((basis = 'estimated') = (verification_status = 'estimated') OR verification_status = 'rejected'),
    ADD COLUMN description text,
    ADD COLUMN volume_ml numeric(10, 2) CHECK (volume_ml > 0),
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE foods DROP CONSTRAINT foods_verification_status_check;
UPDATE foods SET verification_status = 'estimated' WHERE verification_status = 'pending_review';
UPDATE foods SET verification_status = 'incomplete' WHERE NOT has_core_nutrition;
ALTER TABLE foods ADD CONSTRAINT foods_verification_status_check
    CHECK (verification_status IN ('verified', 'estimated', 'unverified', 'incomplete', 'rejected'));

-- 2. Food types and new food columns.
ALTER TABLE foods DROP CONSTRAINT foods_food_type_check;
UPDATE foods SET food_type = 'prepared_food' WHERE food_type = 'prepared_meal';
UPDATE foods SET food_type = 'beverage' WHERE category = 'beverages';
ALTER TABLE foods
    ADD CONSTRAINT foods_food_type_check CHECK (food_type IN ('ingredient', 'prepared_food', 'recipe', 'beverage')),
    ADD COLUMN region text,
    -- complete: reviewed against a label or recipe; derived: from the listed ingredients; incomplete: not known.
    -- Incomplete allergen data is never treated as allergen-free.
    ADD COLUMN allergen_status text NOT NULL DEFAULT 'incomplete' CHECK (allergen_status IN ('complete', 'derived', 'incomplete'));
UPDATE foods SET allergen_status = 'derived';
CREATE INDEX foods_created_idx ON foods (created_at DESC, id);
CREATE INDEX foods_food_type_idx ON foods (food_type);
CREATE INDEX foods_preparation_idx ON foods (preparation_method);
CREATE INDEX foods_cuisine_idx ON foods (lower(cuisine));
CREATE INDEX foods_allergens_idx ON foods USING gin (allergens);
CREATE INDEX foods_diet_tags_idx ON foods USING gin (diet_tags);

-- 3. Nutrients: the full brief list. Rows, not columns, so more can be added the same way.
ALTER TABLE nutrients ADD COLUMN nutrient_group text NOT NULL DEFAULT 'other'
    CHECK (nutrient_group IN ('energy', 'macronutrient', 'mineral', 'vitamin', 'other'));
UPDATE nutrients SET nutrient_group = CASE
    WHEN code = 'energy_kcal' THEN 'energy'
    WHEN code IN ('protein', 'carbohydrate', 'fat', 'saturated_fat', 'fibre', 'sugars') THEN 'macronutrient'
    WHEN code IN ('sodium', 'potassium', 'calcium', 'iron') THEN 'mineral'
    ELSE 'vitamin' END;
INSERT INTO nutrients (code, name, unit, sort_order, is_core, fdc_nutrient_id, nutrient_group) VALUES
    ('monounsaturated_fat', 'Monounsaturated fat', 'g', 52, false, 1292, 'macronutrient'),
    ('polyunsaturated_fat', 'Polyunsaturated fat', 'g', 54, false, 1293, 'macronutrient'),
    ('magnesium', 'Magnesium', 'mg', 112, false, 1090, 'mineral'),
    ('zinc', 'Zinc', 'mg', 114, false, 1095, 'mineral'),
    ('phosphorus', 'Phosphorus', 'mg', 116, false, 1091, 'mineral'),
    ('vitamin_e', 'Vitamin E (alpha-tocopherol)', 'mg', 145, false, 1109, 'vitamin'),
    ('vitamin_b12', 'Vitamin B12', 'µg', 150, false, 1178, 'vitamin'),
    ('folate', 'Folate (DFE)', 'µg', 155, false, 1190, 'vitamin');

-- 4. Categories: configurable tree (admins add rows; no code change needed).
ALTER TABLE food_categories
    ADD COLUMN description text NOT NULL DEFAULT '',
    ADD COLUMN image_url text,
    ADD COLUMN is_active boolean NOT NULL DEFAULT true,
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
    ADD CONSTRAINT food_categories_not_own_parent CHECK (parent_slug IS NULL OR parent_slug <> slug);
INSERT INTO food_categories (slug, name, parent_slug, sort_order) VALUES
    ('breakfast', 'Breakfast foods', NULL, 145),
    ('desserts', 'Desserts', NULL, 150),
    ('white_rice', 'White rice', 'rice_grains', 11),
    ('brown_rice', 'Brown rice', 'rice_grains', 12),
    ('ofada_rice', 'Ofada rice', 'rice_grains', 13),
    ('jollof_rice', 'Jollof rice', 'rice_grains', 14),
    ('fried_rice', 'Fried rice', 'rice_grains', 15),
    ('freshwater_fish', 'Freshwater fish', 'fish_seafood', 71),
    ('saltwater_fish', 'Saltwater fish', 'fish_seafood', 72),
    ('shellfish', 'Shellfish', 'fish_seafood', 73),
    ('smoked_fish', 'Smoked fish', 'fish_seafood', 74),
    ('dried_fish', 'Dried fish', 'fish_seafood', 75);

-- The category and all of its descendants (any depth).
-- +goose StatementBegin
CREATE FUNCTION food_category_tree(root text) RETURNS SETOF text LANGUAGE sql STABLE AS $$
    WITH RECURSIVE tree AS (
        SELECT slug FROM food_categories WHERE slug = root
        UNION SELECT c.slug FROM food_categories c JOIN tree t ON c.parent_slug = t.slug)
    SELECT slug FROM tree
$$;
-- +goose StatementEnd

-- The top-level ancestor of a category (rules that care about "rice and grains" also cover its subcategories).
-- +goose StatementBegin
CREATE FUNCTION food_category_root(start text) RETURNS text LANGUAGE sql STABLE AS $$
    WITH RECURSIVE up AS (
        SELECT slug, parent_slug, 0 AS depth FROM food_categories WHERE slug = start
        UNION ALL SELECT c.slug, c.parent_slug, up.depth + 1 FROM food_categories c JOIN up ON c.slug = up.parent_slug WHERE up.depth < 20)
    SELECT slug FROM up WHERE parent_slug IS NULL ORDER BY depth DESC LIMIT 1
$$;
-- +goose StatementEnd
ALTER TABLE foods ADD COLUMN root_category text;
UPDATE foods SET root_category = food_category_root(category);
ALTER TABLE foods ALTER COLUMN root_category SET NOT NULL;
INSERT INTO food_preparation_methods (slug, name) VALUES ('smoked', 'Smoked');

-- 5. Translations and regional names. Alternative names are kept per language and region; they are search
--    aliases for this food only and never merge distinct foods. foods.local_names is their summary.
CREATE TABLE food_translations (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    food_id            uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    language_code      text NOT NULL CHECK (language_code ~ '^[a-z]{2,3}$'),
    region             text,
    display_name       text NOT NULL,
    alternative_names  text[] NOT NULL DEFAULT '{}',
    notes              text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (food_id, language_code, region)
);
INSERT INTO food_translations (food_id, language_code, region, display_name, alternative_names)
SELECT id, 'en', country_code, name, local_names FROM foods;

-- 6. Ingredients: recipe-level quantities.
ALTER TABLE food_ingredients
    ADD COLUMN quantity numeric(10, 3) CHECK (quantity > 0),
    ADD COLUMN unit text,
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
    ADD CONSTRAINT food_ingredients_quantity_unit CHECK ((quantity IS NULL) = (unit IS NULL));

-- 7. Allergens and dietary attributes carry provenance.
ALTER TABLE food_allergens DROP CONSTRAINT food_allergens_presence_check;
ALTER TABLE food_allergens
    ADD CONSTRAINT food_allergens_presence_check CHECK (presence IN ('contains', 'may_contain')),
    ADD COLUMN verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'unverified')),
    ADD COLUMN data_source_id uuid REFERENCES food_data_sources (id),
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE food_dietary_attributes
    ADD COLUMN value boolean NOT NULL DEFAULT true,
    -- derived: computed from ingredients, allergens or nutrients in code; reviewed: confirmed by a person; label: on pack.
    ADD COLUMN basis text NOT NULL DEFAULT 'derived' CHECK (basis IN ('derived', 'reviewed', 'label')),
    ADD COLUMN verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'unverified')),
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
-- Phase 3a stored compatible diet types here; attributes are now food properties (vegan, gluten_free, ...).
DELETE FROM food_dietary_attributes WHERE attribute IN ('omnivore', 'flexitarian', 'other');

-- 8. Data sources and images.
ALTER TABLE food_data_sources DROP CONSTRAINT food_data_sources_kind_check;
ALTER TABLE food_data_sources
    ADD CONSTRAINT food_data_sources_kind_check CHECK (kind IN ('composition_database', 'research_database', 'food_label',
        'professional_review', 'recipe_calculation', 'estimate')),
    ADD COLUMN attribution text,
    ADD COLUMN access_date date;
UPDATE food_data_sources SET
    attribution = 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central (SR Legacy), 2018. fdc.nal.usda.gov',
    access_date = '2026-12-11'
WHERE slug = 'usda-fdc-sr-legacy';
INSERT INTO food_data_sources (slug, name, kind, publisher, notes, attribution) VALUES
    ('nutriq-recipe-calculation', 'NutriQ recipe calculation', 'recipe_calculation', 'NutriQ',
     'Calculated by the nutrition engine from documented ingredient quantities and their source values. The recipe itself has not been reviewed by a nutrition professional.',
     'Ingredient values: USDA FoodData Central (SR Legacy)')
ON CONFLICT (slug) DO NOTHING; -- kept by a previous Down while recipe values still referenced it

ALTER TABLE food_images
    ADD COLUMN image_type text NOT NULL DEFAULT 'photo' CHECK (image_type IN ('photo', 'illustration', 'thumbnail')),
    ADD COLUMN source text,
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

-- 9. Favourites: one row per user and food (replaces preferences.favourite_food_ids).
CREATE TABLE user_favourite_foods (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    food_id     uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, food_id)
);
CREATE INDEX user_favourite_foods_user_idx ON user_favourite_foods (user_id, created_at DESC);
INSERT INTO user_favourite_foods (user_id, food_id, created_at)
SELECT p.user_id, f.food_id, p.updated_at + (f.ord * interval '1 millisecond')
FROM preferences p CROSS JOIN LATERAL unnest(p.favourite_food_ids) WITH ORDINALITY AS f(food_id, ord)
WHERE EXISTS (SELECT 1 FROM foods WHERE id = f.food_id)
ON CONFLICT DO NOTHING;
ALTER TABLE preferences DROP COLUMN favourite_food_ids;

-- 10. Background imports with per-record failure tracking.
CREATE TABLE food_import_jobs (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by    uuid REFERENCES users (id) ON DELETE SET NULL,
    format        text NOT NULL CHECK (format IN ('csv', 'json')),
    mode          text NOT NULL CHECK (mode IN ('create_only', 'upsert')),
    filename      text,
    status        text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
    -- The uploaded document, kept only until the job has run.
    payload       text,
    total         integer NOT NULL DEFAULT 0,
    created       integer NOT NULL DEFAULT 0,
    updated       integer NOT NULL DEFAULT 0,
    skipped       integer NOT NULL DEFAULT 0,
    failed        integer NOT NULL DEFAULT 0,
    error         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    started_at    timestamptz,
    finished_at   timestamptz
);
CREATE INDEX food_import_jobs_queue_idx ON food_import_jobs (created_at) WHERE status = 'queued';

CREATE TABLE food_import_errors (
    id          bigserial PRIMARY KEY,
    job_id      uuid NOT NULL REFERENCES food_import_jobs (id) ON DELETE CASCADE,
    record      integer NOT NULL,
    slug        text,
    outcome     text NOT NULL CHECK (outcome IN ('failed', 'skipped')),
    field       text,
    message     text NOT NULL
);
CREATE INDEX food_import_errors_job_idx ON food_import_errors (job_id, record);

-- 11. The audit log also covers categories and imports.
ALTER TABLE food_audit_log ALTER COLUMN food_id DROP NOT NULL,
    ADD COLUMN entity text NOT NULL DEFAULT 'food' CHECK (entity IN ('food', 'category', 'data_source', 'import')),
    ADD COLUMN entity_key text;
CREATE INDEX food_audit_log_entity_idx ON food_audit_log (entity, entity_key, created_at DESC);

-- +goose Down
DELETE FROM food_audit_log WHERE food_id IS NULL;
DROP INDEX food_audit_log_entity_idx;
ALTER TABLE food_audit_log DROP COLUMN entity, DROP COLUMN entity_key, ALTER COLUMN food_id SET NOT NULL;
DROP TABLE food_import_errors;
DROP TABLE food_import_jobs;
ALTER TABLE preferences ADD COLUMN favourite_food_ids uuid[] NOT NULL DEFAULT '{}';
UPDATE preferences p SET favourite_food_ids = COALESCE((SELECT array_agg(food_id ORDER BY created_at)
    FROM user_favourite_foods u WHERE u.user_id = p.user_id), '{}');
DROP TABLE user_favourite_foods;
ALTER TABLE food_images DROP COLUMN image_type, DROP COLUMN source, DROP COLUMN created_at;
DELETE FROM food_data_sources s WHERE slug = 'nutriq-recipe-calculation'
    AND NOT EXISTS (SELECT 1 FROM food_nutrients WHERE data_source_id = s.id)
    AND NOT EXISTS (SELECT 1 FROM food_serving_sizes WHERE data_source_id = s.id);
UPDATE food_data_sources SET kind = 'composition_database' WHERE kind = 'research_database';
ALTER TABLE food_data_sources DROP CONSTRAINT food_data_sources_kind_check, DROP COLUMN attribution, DROP COLUMN access_date;
ALTER TABLE food_data_sources ADD CONSTRAINT food_data_sources_kind_check
    CHECK (kind IN ('composition_database', 'food_label', 'professional_review', 'recipe_calculation', 'estimate'));
ALTER TABLE food_dietary_attributes DROP COLUMN value, DROP COLUMN basis, DROP COLUMN verification_status, DROP COLUMN created_at;
ALTER TABLE food_allergens DROP COLUMN verification_status, DROP COLUMN data_source_id, DROP COLUMN created_at, DROP COLUMN updated_at;
ALTER TABLE food_ingredients DROP CONSTRAINT food_ingredients_quantity_unit, DROP COLUMN quantity, DROP COLUMN unit, DROP COLUMN created_at;
DROP TABLE food_translations;
UPDATE foods SET category = 'rice_grains' WHERE category IN ('white_rice', 'brown_rice', 'ofada_rice', 'jollof_rice', 'fried_rice', 'breakfast');
UPDATE foods SET category = 'fish_seafood' WHERE category IN ('freshwater_fish', 'saltwater_fish', 'shellfish', 'smoked_fish', 'dried_fish');
UPDATE foods SET category = 'snacks' WHERE category = 'desserts';
ALTER TABLE foods DROP COLUMN root_category;
DROP FUNCTION food_category_root(text);
DROP FUNCTION food_category_tree(text);
UPDATE foods SET preparation_method = NULL WHERE preparation_method = 'smoked';
DELETE FROM food_preparation_methods WHERE slug = 'smoked';
DELETE FROM food_categories WHERE parent_slug IN ('rice_grains', 'fish_seafood');
DELETE FROM food_categories WHERE slug IN ('breakfast', 'desserts');
DELETE FROM food_categories WHERE slug NOT IN ('rice_grains', 'tubers', 'legumes', 'fruits', 'vegetables', 'meat_poultry', 'eggs',
    'fish_seafood', 'dairy', 'nuts_seeds', 'oils_fats', 'snacks', 'beverages', 'soups_stews', 'prepared_meals', 'swallows')
    AND NOT EXISTS (SELECT 1 FROM foods f WHERE f.category = food_categories.slug);
ALTER TABLE food_categories DROP CONSTRAINT food_categories_not_own_parent, DROP COLUMN description, DROP COLUMN image_url,
    DROP COLUMN is_active, DROP COLUMN created_at, DROP COLUMN updated_at;
DELETE FROM food_nutrients WHERE nutrient_code IN ('monounsaturated_fat', 'polyunsaturated_fat', 'magnesium', 'zinc', 'phosphorus',
    'vitamin_e', 'vitamin_b12', 'folate');
DELETE FROM nutrients WHERE code IN ('monounsaturated_fat', 'polyunsaturated_fat', 'magnesium', 'zinc', 'phosphorus',
    'vitamin_e', 'vitamin_b12', 'folate');
ALTER TABLE nutrients DROP COLUMN nutrient_group;
DROP INDEX foods_diet_tags_idx;
DROP INDEX foods_allergens_idx;
DROP INDEX foods_cuisine_idx;
DROP INDEX foods_preparation_idx;
DROP INDEX foods_food_type_idx;
DROP INDEX foods_created_idx;
ALTER TABLE foods DROP CONSTRAINT foods_food_type_check, DROP COLUMN region, DROP COLUMN allergen_status;
UPDATE foods SET food_type = 'prepared_meal' WHERE food_type IN ('prepared_food', 'recipe');
UPDATE foods SET food_type = 'ingredient' WHERE food_type = 'beverage';
ALTER TABLE foods ADD CONSTRAINT foods_food_type_check CHECK (food_type IN ('ingredient', 'prepared_meal'));
ALTER TABLE foods DROP CONSTRAINT foods_verification_status_check;
UPDATE foods SET verification_status = CASE WHEN verification_status IN ('estimated', 'incomplete') THEN 'pending_review'
    WHEN verification_status = 'rejected' THEN 'unverified' ELSE verification_status END;
ALTER TABLE foods ADD CONSTRAINT foods_verification_status_check CHECK (verification_status IN ('verified', 'unverified', 'pending_review'));
ALTER TABLE food_serving_sizes DROP CONSTRAINT food_serving_sizes_estimate_check, DROP CONSTRAINT food_serving_sizes_verification_status_check,
    DROP COLUMN description, DROP COLUMN volume_ml, DROP COLUMN created_at, DROP COLUMN updated_at;
UPDATE food_serving_sizes SET verification_status = CASE WHEN verification_status = 'verified' THEN 'verified' ELSE 'pending_review' END;
ALTER TABLE food_serving_sizes ADD CONSTRAINT food_serving_sizes_verification_status_check
    CHECK (verification_status IN ('verified', 'unverified', 'pending_review'));
ALTER TABLE food_nutrients DROP CONSTRAINT food_nutrients_estimate_check, DROP CONSTRAINT food_nutrients_verification_status_check,
    DROP COLUMN created_at;
UPDATE food_nutrients SET verification_status = CASE WHEN verification_status = 'verified' THEN 'verified'
    WHEN verification_status = 'estimated' THEN 'pending_review' ELSE 'unverified' END;
ALTER TABLE food_nutrients
    ADD CONSTRAINT food_nutrients_verification_status_check CHECK (verification_status IN ('verified', 'unverified', 'pending_review')),
    ADD CONSTRAINT food_nutrients_check CHECK (NOT (basis = 'estimated' AND verification_status = 'verified'));
