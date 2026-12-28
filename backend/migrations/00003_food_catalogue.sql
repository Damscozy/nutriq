-- +goose Up
-- Phase 3: normalised food catalogue (ADR-007).
--
-- Design notes:
--   * The child tables below are the source of truth for a food's nutrients, servings, allergens, dietary
--     attributes, ingredients and images. The matching array/numeric columns on `foods` (kcal_100g, allergens,
--     diet_tags, ingredients, serving_size_g, image_url, ...) are a summary refreshed by RefreshFoodSummary in the
--     same transaction as every catalogue write. Planning, the assistant and allergy filters keep reading the
--     summary columns, so their hot paths do not change.
--   * Nutrients are rows, not columns, so adding a nutrient is an INSERT into `nutrients`, not a schema change.
--   * Every nutrient value carries its source, reference quantity, unit, basis (measured/label/calculated/
--     estimated) and verification status. Estimates are never presented as verified.
--   * Portion units other than mass are food-specific (food_serving_sizes); nothing assumes a universal cup or piece.
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE TABLE food_categories (
    slug         text PRIMARY KEY,
    name         text NOT NULL,
    parent_slug  text REFERENCES food_categories (slug),
    sort_order   integer NOT NULL DEFAULT 0
);
INSERT INTO food_categories (slug, name, sort_order) VALUES
    ('rice_grains', 'Rice & grains', 10),
    ('tubers', 'Tubers & root vegetables', 20),
    ('legumes', 'Beans & legumes', 30),
    ('fruits', 'Fruits', 40),
    ('vegetables', 'Vegetables', 50),
    ('meat_poultry', 'Meat & poultry', 60),
    ('eggs', 'Eggs', 65),
    ('fish_seafood', 'Fish & seafood', 70),
    ('dairy', 'Dairy & alternatives', 80),
    ('nuts_seeds', 'Nuts & seeds', 90),
    ('oils_fats', 'Oils & fats', 100),
    ('snacks', 'Snacks', 110),
    ('beverages', 'Beverages', 120),
    ('soups_stews', 'Soups & stews', 130),
    ('prepared_meals', 'Prepared meals', 140);
INSERT INTO food_categories (slug, name, parent_slug, sort_order) VALUES ('swallows', 'Swallows', 'tubers', 25);

CREATE TABLE food_preparation_methods (
    slug  text PRIMARY KEY,
    name  text NOT NULL
);
INSERT INTO food_preparation_methods (slug, name) VALUES
    ('raw', 'Raw'), ('boiled', 'Boiled'), ('steamed', 'Steamed'), ('fried', 'Fried'), ('deep_fried', 'Deep fried'),
    ('grilled', 'Grilled'), ('roasted', 'Roasted'), ('baked', 'Baked'), ('stewed', 'Stewed / cooked in sauce'),
    ('fermented', 'Fermented'), ('pounded', 'Pounded'), ('reconstituted', 'Mixed with hot water'),
    ('brewed', 'Brewed'), ('dried', 'Dried'), ('canned', 'Canned');

CREATE TABLE food_data_sources (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        text NOT NULL UNIQUE,
    name        text NOT NULL,
    kind        text NOT NULL CHECK (kind IN ('composition_database', 'food_label', 'professional_review', 'recipe_calculation', 'estimate')),
    publisher   text,
    version     text,
    url         text,
    licence     text,
    notes       text,
    created_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO food_data_sources (slug, name, kind, publisher, version, url, licence, notes) VALUES
    ('usda-fdc-sr-legacy', 'USDA FoodData Central, SR Legacy', 'composition_database', 'U.S. Department of Agriculture, Agricultural Research Service',
     '2018-04', 'https://fdc.nal.usda.gov/', 'CC0 1.0 (public domain)', 'Imported by machine from the official SR Legacy JSON download (cmd/fdc-extract).'),
    ('nutriq-recipe-estimate', 'NutriQ recipe estimate', 'estimate', 'NutriQ', NULL, NULL, NULL,
     'Estimated from typical home recipes. Requires review by a nutrition professional before it can be marked verified.');

CREATE TABLE nutrients (
    code              text PRIMARY KEY,
    name              text NOT NULL,
    unit              text NOT NULL CHECK (unit IN ('kcal', 'g', 'mg', 'µg')),
    sort_order        integer NOT NULL,
    is_core           boolean NOT NULL DEFAULT false,
    fdc_nutrient_id   integer UNIQUE
);
INSERT INTO nutrients (code, name, unit, sort_order, is_core, fdc_nutrient_id) VALUES
    ('energy_kcal', 'Energy', 'kcal', 10, true, 1008),
    ('protein', 'Protein', 'g', 20, true, 1003),
    ('carbohydrate', 'Carbohydrate', 'g', 30, true, 1005),
    ('fat', 'Total fat', 'g', 40, true, 1004),
    ('saturated_fat', 'Saturated fat', 'g', 50, false, 1258),
    ('fibre', 'Fibre', 'g', 60, false, 1079),
    ('sugars', 'Sugars', 'g', 70, false, 2000),
    ('sodium', 'Sodium', 'mg', 80, false, 1093),
    ('potassium', 'Potassium', 'mg', 90, false, 1092),
    ('calcium', 'Calcium', 'mg', 100, false, 1087),
    ('iron', 'Iron', 'mg', 110, false, 1089),
    ('vitamin_a', 'Vitamin A (RAE)', 'µg', 120, false, 1106),
    ('vitamin_c', 'Vitamin C', 'mg', 130, false, 1162),
    ('vitamin_d', 'Vitamin D', 'µg', 140, false, 1114);

-- Existing slugs are remapped onto the new taxonomy before the foreign key is added.
UPDATE foods SET category = CASE category
    WHEN 'grains_starches' THEN 'rice_grains'
    WHEN 'breakfast' THEN 'rice_grains'
    WHEN 'proteins' THEN 'meat_poultry'
    WHEN 'eggs_dairy' THEN 'dairy'
    ELSE category END;

ALTER TABLE foods
    ADD COLUMN food_type            text NOT NULL DEFAULT 'ingredient' CHECK (food_type IN ('ingredient', 'prepared_meal')),
    ADD COLUMN cuisine              text,
    ADD COLUMN preparation_method   text REFERENCES food_preparation_methods (slug),
    ADD COLUMN status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    ADD COLUMN has_core_nutrition   boolean NOT NULL DEFAULT true,
    ADD COLUMN nutrition_reviewed_at date,
    ADD CONSTRAINT foods_category_fk FOREIGN KEY (category) REFERENCES food_categories (slug);
-- The search document lives in its own table so `SELECT * FROM foods` never carries a tsvector.
CREATE TABLE food_search (
    food_id   uuid PRIMARY KEY REFERENCES foods (id) ON DELETE CASCADE,
    document  tsvector NOT NULL
);
CREATE INDEX food_search_document_idx ON food_search USING gin (document);
CREATE INDEX foods_status_idx ON foods (status) WHERE status = 'active';

CREATE TABLE food_nutrients (
    food_id              uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    nutrient_code        text NOT NULL REFERENCES nutrients (code),
    amount               numeric(12, 4) NOT NULL CHECK (amount >= 0),
    per_quantity         numeric(8, 2) NOT NULL DEFAULT 100 CHECK (per_quantity > 0),
    per_unit             text NOT NULL DEFAULT 'g' CHECK (per_unit IN ('g', 'ml')),
    basis                text NOT NULL CHECK (basis IN ('measured', 'label', 'calculated', 'estimated')),
    verification_status  text NOT NULL CHECK (verification_status IN ('verified', 'unverified', 'pending_review')),
    data_source_id       uuid NOT NULL REFERENCES food_data_sources (id),
    source_reference     text,
    reviewed_at          date,
    updated_at           timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (food_id, nutrient_code),
    -- An estimate can be reviewed, but it is never a verified measurement.
    CHECK (NOT (basis = 'estimated' AND verification_status = 'verified'))
);

CREATE TABLE food_serving_sizes (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    food_id              uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    label                text NOT NULL,
    quantity             numeric(8, 3) NOT NULL CHECK (quantity > 0),
    unit                 text NOT NULL,
    grams                numeric(8, 2) NOT NULL CHECK (grams > 0),
    is_default           boolean NOT NULL DEFAULT false,
    basis                text NOT NULL CHECK (basis IN ('measured', 'label', 'estimated')),
    verification_status  text NOT NULL CHECK (verification_status IN ('verified', 'unverified', 'pending_review')),
    data_source_id       uuid NOT NULL REFERENCES food_data_sources (id),
    source_reference     text,
    sort_order           integer NOT NULL DEFAULT 0,
    UNIQUE (food_id, label)
);
CREATE UNIQUE INDEX food_serving_sizes_default_idx ON food_serving_sizes (food_id) WHERE is_default;

CREATE TABLE food_ingredients (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    food_id             uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    position            integer NOT NULL,
    name                text NOT NULL,
    ingredient_food_id  uuid REFERENCES foods (id) ON DELETE SET NULL,
    grams_per_100g      numeric(7, 2) CHECK (grams_per_100g > 0),
    notes               text,
    UNIQUE (food_id, position)
);
CREATE INDEX food_ingredients_ingredient_idx ON food_ingredients (ingredient_food_id);

CREATE TABLE food_allergens (
    food_id   uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    allergen  text NOT NULL CHECK (allergen IN ('peanut', 'tree_nut', 'milk', 'egg', 'fish', 'shellfish', 'soy', 'wheat_gluten', 'sesame')),
    presence  text NOT NULL CHECK (presence IN ('contains', 'may_contain')),
    notes     text,
    PRIMARY KEY (food_id, allergen)
);

CREATE TABLE food_dietary_attributes (
    food_id    uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    attribute  text NOT NULL,
    PRIMARY KEY (food_id, attribute)
);

CREATE TABLE food_images (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    food_id      uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    url          text NOT NULL,
    alt_text     text NOT NULL DEFAULT '',
    attribution  text,
    licence      text,
    is_primary   boolean NOT NULL DEFAULT false,
    sort_order   integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX food_images_primary_idx ON food_images (food_id) WHERE is_primary;

-- Who changed which food, and how (admin catalogue management).
CREATE TABLE food_audit_log (
    id             bigserial PRIMARY KEY,
    food_id        uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
    actor_user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
    action         text NOT NULL,
    changes        jsonb NOT NULL DEFAULT '{}',
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX food_audit_log_food_idx ON food_audit_log (food_id, created_at DESC);

-- Recent searches are per user and capped in code; they are deleted with the account.
CREATE TABLE user_food_searches (
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    query       text NOT NULL,
    normalised  text NOT NULL,
    searched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, normalised)
);
CREATE INDEX user_food_searches_recent_idx ON user_food_searches (user_id, searched_at DESC);

-- Catalogue roles. Checked against the database on every admin request, never trusted from the token.
ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'nutrition_data_manager'));

-- Backfill: existing rows become normalised children, then the summary is recomputed.
INSERT INTO food_nutrients (food_id, nutrient_code, amount, basis, verification_status, data_source_id, source_reference)
SELECT f.id, n.code, n.amount,
       CASE WHEN f.verification_status = 'pending_review' THEN 'estimated' ELSE 'measured' END,
       f.verification_status,
       (SELECT id FROM food_data_sources WHERE slug = CASE WHEN f.verification_status = 'pending_review'
            THEN 'nutriq-recipe-estimate' ELSE 'usda-fdc-sr-legacy' END),
       f.source_reference
FROM foods f
CROSS JOIN LATERAL (VALUES ('energy_kcal', f.kcal_100g), ('protein', f.protein_100g), ('carbohydrate', f.carbs_100g),
                           ('fat', f.fat_100g), ('fibre', f.fiber_100g)) AS n(code, amount)
WHERE n.amount IS NOT NULL;

INSERT INTO food_serving_sizes (food_id, label, quantity, unit, grams, is_default, basis, verification_status, data_source_id)
SELECT id, serving_description, 1, 'serving', serving_size_g, true, 'estimated', 'pending_review',
       (SELECT id FROM food_data_sources WHERE slug = 'nutriq-recipe-estimate')
FROM foods;

INSERT INTO food_allergens (food_id, allergen, presence)
SELECT id, unnest(allergens), 'contains' FROM foods;

INSERT INTO food_dietary_attributes (food_id, attribute)
SELECT id, unnest(diet_tags) FROM foods;

INSERT INTO food_ingredients (food_id, position, name)
SELECT f.id, i.ord::int, i.name FROM foods f CROSS JOIN LATERAL unnest(f.ingredients) WITH ORDINALITY AS i(name, ord);

INSERT INTO food_search (food_id, document)
SELECT f.id,
    setweight(to_tsvector('simple', unaccent(f.name)), 'A') ||
    setweight(to_tsvector('simple', unaccent(array_to_string(f.local_names, ' '))), 'A') ||
    setweight(to_tsvector('simple', unaccent(COALESCE(f.cuisine, '') || ' ' || (SELECT c.name FROM food_categories c WHERE c.slug = f.category))), 'B') ||
    setweight(to_tsvector('simple', unaccent(array_to_string(f.ingredients, ' '))), 'C')
FROM foods f;

-- +goose Down
ALTER TABLE users DROP COLUMN role;
DROP TABLE user_food_searches;
DROP TABLE food_audit_log;
DROP TABLE food_images;
DROP TABLE food_dietary_attributes;
DROP TABLE food_allergens;
DROP TABLE food_ingredients;
DROP TABLE food_serving_sizes;
DROP TABLE food_nutrients;
DROP TABLE food_search;
ALTER TABLE foods DROP CONSTRAINT foods_category_fk,
    DROP COLUMN food_type, DROP COLUMN cuisine, DROP COLUMN preparation_method, DROP COLUMN status,
    DROP COLUMN has_core_nutrition, DROP COLUMN nutrition_reviewed_at;
UPDATE foods SET category = CASE category
    WHEN 'rice_grains' THEN 'grains_starches'
    WHEN 'tubers' THEN 'grains_starches'
    WHEN 'meat_poultry' THEN 'proteins'
    WHEN 'dairy' THEN 'eggs_dairy'
    WHEN 'eggs' THEN 'eggs_dairy'
    WHEN 'nuts_seeds' THEN 'snacks'
    WHEN 'oils_fats' THEN 'snacks'
    WHEN 'beverages' THEN 'snacks'
    WHEN 'prepared_meals' THEN 'grains_starches'
    ELSE category END;
DROP TABLE nutrients;
DROP TABLE food_data_sources;
DROP TABLE food_preparation_methods;
DROP TABLE food_categories;
