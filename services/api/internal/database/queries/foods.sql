-- name: SearchCatalogue :many
-- Ranked, filtered catalogue search. Returns ids in order; callers load rows with GetFoodsByIDs.
-- tsq is a prefix tsquery built in Go from sanitised tokens; raw is the cleaned query for trigram fallback
-- (misspellings such as "jolof" or "moinmoin").
SELECT s.id, s.rank::float8 AS rank, s.total::int AS total FROM (
    SELECT f.id, f.name, f.kcal_100g, f.protein_100g, count(*) OVER () AS total,
        CASE WHEN sqlc.narg('raw')::text IS NULL THEN 0 ELSE
            ts_rank_cd(fs.document, to_tsquery('simple', sqlc.narg('tsq')::text))
            + greatest(similarity(unaccent(f.name), unaccent(sqlc.narg('raw')::text)),
                       word_similarity(unaccent(sqlc.narg('raw')::text), unaccent(array_to_string(f.local_names, ' '))))
        END AS rank,
        COALESCE(p.users, 0) AS popularity
    FROM foods f
    JOIN food_search fs ON fs.food_id = f.id
    LEFT JOIN (
        SELECT mi.food_id, count(DISTINCT m.user_id) AS users
        FROM meal_items mi JOIN meals m ON m.id = mi.meal_id
        WHERE m.created_at > now() - interval '90 days' AND (m.status = 'completed' OR m.review_status = 'accepted')
        GROUP BY mi.food_id
    ) p ON p.food_id = f.id
    WHERE (sqlc.arg('include_archived')::boolean OR f.status = 'active')
      AND (sqlc.narg('raw')::text IS NULL
           OR fs.document @@ to_tsquery('simple', sqlc.narg('tsq')::text)
           OR similarity(unaccent(f.name), unaccent(sqlc.narg('raw')::text)) > 0.3
           OR word_similarity(unaccent(sqlc.narg('raw')::text), unaccent(array_to_string(f.local_names, ' '))) > 0.55)
      AND (sqlc.narg('category')::text IS NULL OR f.category = sqlc.narg('category')::text
           OR f.category IN (SELECT c.slug FROM food_categories c WHERE c.parent_slug = sqlc.narg('category')::text))
      AND (sqlc.narg('food_type')::text IS NULL OR f.food_type = sqlc.narg('food_type')::text)
      AND (sqlc.narg('cuisine')::text IS NULL OR lower(f.cuisine) = lower(sqlc.narg('cuisine')::text))
      AND (sqlc.narg('country')::text IS NULL OR f.country_code = sqlc.narg('country')::text)
      AND (sqlc.narg('diet')::text IS NULL OR sqlc.narg('diet')::text = ANY (f.diet_tags))
      AND (cardinality(sqlc.arg('exclude_allergens')::text[]) = 0 OR NOT (f.allergens && sqlc.arg('exclude_allergens')::text[]))
      AND (cardinality(sqlc.arg('ids')::uuid[]) = 0 OR f.id = ANY (sqlc.arg('ids')::uuid[]))
      AND (sqlc.narg('verification')::text IS NULL OR f.verification_status = sqlc.narg('verification')::text)
      AND (NOT sqlc.arg('with_nutrition_only')::boolean OR f.has_core_nutrition)
      AND (sqlc.narg('ingredient')::text IS NULL OR EXISTS (
            SELECT 1 FROM food_ingredients fi LEFT JOIN foods i ON i.id = fi.ingredient_food_id
            WHERE fi.food_id = f.id
              AND (unaccent(fi.name) ILIKE '%' || unaccent(sqlc.narg('ingredient')::text) || '%'
                   OR unaccent(i.name) ILIKE '%' || unaccent(sqlc.narg('ingredient')::text) || '%'
                   OR i.slug = sqlc.narg('ingredient')::text)))
) s
ORDER BY
    CASE WHEN sqlc.arg('sort')::text = 'relevance' THEN s.rank END DESC,
    CASE WHEN sqlc.arg('sort')::text = 'popular' THEN s.popularity END DESC,
    CASE WHEN sqlc.arg('sort')::text = 'energy_asc' THEN s.kcal_100g END ASC,
    CASE WHEN sqlc.arg('sort')::text = 'energy_desc' THEN s.kcal_100g END DESC,
    CASE WHEN sqlc.arg('sort')::text = 'protein_desc' THEN s.protein_100g END DESC,
    s.name, s.id
LIMIT sqlc.arg('lim') OFFSET sqlc.arg('off');

-- name: PopularFoods :many
-- Foods most often accepted or eaten in plans over the last 90 days, counted by distinct users so no single
-- account dominates. Only foods with real usage are returned; nothing is promoted without data.
SELECT mi.food_id, count(DISTINCT m.user_id)::int AS users
FROM meal_items mi
JOIN meals m ON m.id = mi.meal_id
JOIN foods f ON f.id = mi.food_id
WHERE m.created_at > now() - interval '90 days' AND f.status = 'active'
  AND (m.status = 'completed' OR m.review_status = 'accepted')
GROUP BY mi.food_id
ORDER BY users DESC, mi.food_id
LIMIT $1;

-- name: GetFood :one
SELECT * FROM foods WHERE id = $1;

-- name: GetFoodBySlug :one
SELECT * FROM foods WHERE slug = $1;

-- name: GetFoodsByIDs :many
SELECT * FROM foods WHERE id = ANY ($1::uuid[]);

-- name: ListAllFoods :many
-- Planning input: only active foods that have energy and all three macros.
SELECT * FROM foods WHERE status = 'active' AND has_core_nutrition ORDER BY name;

-- name: ListFoodCategories :many
SELECT c.slug, c.name, c.parent_slug, c.sort_order,
    (SELECT count(*) FROM foods f WHERE f.status = 'active'
        AND (f.category = c.slug OR f.category IN (SELECT s.slug FROM food_categories s WHERE s.parent_slug = c.slug)))::int AS count
FROM food_categories c
ORDER BY c.sort_order, c.slug;

-- name: ListNutrients :many
SELECT * FROM nutrients ORDER BY sort_order, code;

-- name: ListPreparationMethods :many
SELECT * FROM food_preparation_methods ORDER BY slug;

-- name: ListFoodNutrients :many
SELECT fn.*, n.name AS nutrient_name, n.unit AS nutrient_unit, n.sort_order
FROM food_nutrients fn JOIN nutrients n ON n.code = fn.nutrient_code
WHERE fn.food_id = ANY ($1::uuid[])
ORDER BY fn.food_id, n.sort_order;

-- name: ListFoodServings :many
SELECT * FROM food_serving_sizes WHERE food_id = ANY ($1::uuid[]) ORDER BY food_id, sort_order, label;

-- name: ListFoodAllergens :many
SELECT * FROM food_allergens WHERE food_id = $1 ORDER BY allergen;

-- name: ListFoodDietaryAttributes :many
SELECT attribute FROM food_dietary_attributes WHERE food_id = $1 ORDER BY attribute;

-- name: ListFoodIngredients :many
SELECT fi.*, i.name AS ingredient_food_name, i.slug AS ingredient_food_slug
FROM food_ingredients fi LEFT JOIN foods i ON i.id = fi.ingredient_food_id
WHERE fi.food_id = $1 ORDER BY fi.position;

-- name: ListFoodImages :many
SELECT * FROM food_images WHERE food_id = $1 ORDER BY is_primary DESC, sort_order;

-- name: ListDataSources :many
SELECT * FROM food_data_sources ORDER BY name;

-- name: GetDataSourcesByIDs :many
SELECT * FROM food_data_sources WHERE id = ANY ($1::uuid[]) ORDER BY name;

-- name: GetDataSourceBySlug :one
SELECT * FROM food_data_sources WHERE slug = $1;

-- name: UpsertDataSource :one
INSERT INTO food_data_sources (slug, name, kind, publisher, version, url, licence, notes)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, kind = EXCLUDED.kind, publisher = EXCLUDED.publisher,
    version = EXCLUDED.version, url = EXCLUDED.url, licence = EXCLUDED.licence, notes = EXCLUDED.notes
RETURNING *;

-- name: InsertFoodCore :one
INSERT INTO foods (slug, name, local_names, category, country_code, description, food_type, cuisine, preparation_method,
    meal_roles, price_amount, price_currency, price_per_g, status,
    serving_size_g, serving_description, kcal_100g, protein_100g, carbs_100g, fat_100g, source_name, verification_status)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 100, '100 g', 0, 0, 0, 0, '', 'unverified')
RETURNING id;

-- name: UpdateFoodCore :exec
UPDATE foods SET slug = $2, name = $3, local_names = $4, category = $5, country_code = $6, description = $7,
    food_type = $8, cuisine = $9, preparation_method = $10, meal_roles = $11, price_amount = $12,
    price_currency = $13, price_per_g = $14, status = $15, updated_at = now()
WHERE id = $1;

-- name: SetFoodStatus :execrows
UPDATE foods SET status = $2, updated_at = now() WHERE id = $1;

-- name: DeleteFoodNutrients :exec
DELETE FROM food_nutrients WHERE food_id = $1;

-- name: InsertFoodNutrient :exec
INSERT INTO food_nutrients (food_id, nutrient_code, amount, per_quantity, per_unit, basis, verification_status,
    data_source_id, source_reference, reviewed_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);

-- name: DeleteFoodServings :exec
DELETE FROM food_serving_sizes WHERE food_id = $1;

-- name: InsertFoodServing :exec
INSERT INTO food_serving_sizes (food_id, label, quantity, unit, grams, is_default, basis, verification_status,
    data_source_id, source_reference, sort_order)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11);

-- name: DeleteFoodAllergens :exec
DELETE FROM food_allergens WHERE food_id = $1;

-- name: InsertFoodAllergen :exec
INSERT INTO food_allergens (food_id, allergen, presence, notes) VALUES ($1, $2, $3, $4);

-- name: DeleteFoodDietaryAttributes :exec
DELETE FROM food_dietary_attributes WHERE food_id = $1;

-- name: InsertFoodDietaryAttribute :exec
INSERT INTO food_dietary_attributes (food_id, attribute) VALUES ($1, $2);

-- name: DeleteFoodIngredients :exec
DELETE FROM food_ingredients WHERE food_id = $1;

-- name: InsertFoodIngredient :exec
INSERT INTO food_ingredients (food_id, position, name, ingredient_food_id, grams_per_100g, notes)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: DeleteFoodImages :exec
DELETE FROM food_images WHERE food_id = $1;

-- name: InsertFoodImage :exec
INSERT INTO food_images (food_id, url, alt_text, attribution, licence, is_primary, sort_order)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: SetNutrientVerification :execrows
-- Review step: estimates may move to unverified/pending_review but never to verified (table CHECK).
UPDATE food_nutrients SET verification_status = $2, reviewed_at = $3, updated_at = now() WHERE food_id = $1;

-- name: RefreshFoodSummary :exec
-- Recomputes the summary columns on foods from the normalised child tables (see migration 00003).
UPDATE foods f SET
    kcal_100g = COALESCE((SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'energy_kcal'), 0),
    protein_100g = COALESCE((SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'protein'), 0),
    carbs_100g = COALESCE((SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'carbohydrate'), 0),
    fat_100g = COALESCE((SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'fat'), 0),
    fiber_100g = (SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'fibre'),
    has_core_nutrition = (SELECT count(*) FROM food_nutrients WHERE food_id = f.id
        AND nutrient_code IN ('energy_kcal', 'protein', 'carbohydrate', 'fat')) = 4,
    verification_status = COALESCE((SELECT CASE
            WHEN bool_or(verification_status = 'pending_review') THEN 'pending_review'
            WHEN bool_or(verification_status = 'unverified') THEN 'unverified'
            ELSE 'verified' END
        FROM food_nutrients WHERE food_id = f.id AND nutrient_code IN ('energy_kcal', 'protein', 'carbohydrate', 'fat')), 'unverified'),
    source_name = COALESCE((SELECT s.name FROM food_nutrients fn JOIN food_data_sources s ON s.id = fn.data_source_id
        WHERE fn.food_id = f.id AND fn.nutrient_code = 'energy_kcal'), 'No nutrition data yet'),
    source_reference = (SELECT source_reference FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'energy_kcal'),
    nutrition_reviewed_at = (SELECT max(reviewed_at) FROM food_nutrients WHERE food_id = f.id),
    allergens = COALESCE((SELECT array_agg(allergen ORDER BY allergen) FROM food_allergens WHERE food_id = f.id), '{}'),
    diet_tags = COALESCE((SELECT array_agg(attribute ORDER BY attribute) FROM food_dietary_attributes WHERE food_id = f.id), '{}'),
    ingredients = COALESCE((SELECT array_agg(name ORDER BY position) FROM food_ingredients WHERE food_id = f.id), '{}'),
    serving_size_g = COALESCE((SELECT grams FROM food_serving_sizes WHERE food_id = f.id AND is_default), 100),
    serving_description = COALESCE((SELECT label FROM food_serving_sizes WHERE food_id = f.id AND is_default), '100 g'),
    image_url = (SELECT url FROM food_images WHERE food_id = f.id AND is_primary),
    updated_at = now()
WHERE f.id = $1;

-- name: RefreshFoodSearch :exec
INSERT INTO food_search (food_id, document)
SELECT f.id,
    setweight(to_tsvector('simple', unaccent(f.name)), 'A') ||
    setweight(to_tsvector('simple', unaccent(array_to_string(f.local_names, ' '))), 'A') ||
    setweight(to_tsvector('simple', unaccent(COALESCE(f.cuisine, '') || ' ' ||
        COALESCE((SELECT c.name FROM food_categories c WHERE c.slug = f.category), ''))), 'B') ||
    setweight(to_tsvector('simple', unaccent(COALESCE((SELECT string_agg(name, ' ') FROM food_ingredients WHERE food_id = f.id), ''))), 'C')
FROM foods f WHERE f.id = $1
ON CONFLICT (food_id) DO UPDATE SET document = EXCLUDED.document;

-- name: InsertFoodAudit :exec
INSERT INTO food_audit_log (food_id, actor_user_id, action, changes) VALUES ($1, $2, $3, $4);

-- name: ListFoodAudit :many
SELECT * FROM food_audit_log WHERE food_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100;

-- name: UpsertRecentSearch :exec
INSERT INTO user_food_searches (user_id, query, normalised) VALUES ($1, $2, $3)
ON CONFLICT (user_id, normalised) DO UPDATE SET query = EXCLUDED.query, searched_at = now();

-- name: TrimRecentSearches :exec
DELETE FROM user_food_searches u WHERE u.user_id = $1 AND u.normalised NOT IN (
    SELECT normalised FROM user_food_searches WHERE user_id = $1 ORDER BY searched_at DESC LIMIT 20);

-- name: ListRecentSearches :many
SELECT query, searched_at FROM user_food_searches WHERE user_id = $1 ORDER BY searched_at DESC LIMIT $2;

-- name: ClearRecentSearches :exec
DELETE FROM user_food_searches WHERE user_id = $1;

-- name: GetUserRole :one
SELECT role FROM users WHERE id = $1;

-- name: SetUserRoleByEmail :execrows
UPDATE users SET role = $2, updated_at = now() WHERE email = $1;
