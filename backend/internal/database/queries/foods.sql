-- name: SearchCatalogue :many
-- Ranked, filtered catalogue search. Returns ids in order; callers load rows with GetFoodsByIDs.
-- tsq is a prefix tsquery built in Go from sanitised tokens; raw is the cleaned query for trigram fallback
-- (misspellings such as "jolof" or "moinmoin").
SELECT s.id, s.rank::float8 AS rank, s.total::int AS total FROM (
    SELECT f.id, f.name, f.kcal_100g, f.protein_100g, f.created_at, count(*) OVER () AS total,
        CASE WHEN sqlc.narg('raw')::text IS NULL THEN 0 ELSE
            ts_rank_cd(fs.document, to_tsquery('simple', sqlc.narg('tsq')::text))
            + greatest(similarity(unaccent(f.name), unaccent(sqlc.narg('raw')::text)),
                       word_similarity(unaccent(sqlc.narg('raw')::text), unaccent(array_to_string(f.local_names, ' '))))
        END AS rank,
        COALESCE(p.users, 0) AS popularity
    FROM foods f
    JOIN food_search fs ON fs.food_id = f.id
    LEFT JOIN food_popularity p ON p.food_id = f.id
    WHERE (sqlc.arg('include_archived')::boolean OR f.status = 'active')
      AND (sqlc.narg('raw')::text IS NULL
           OR fs.document @@ to_tsquery('simple', sqlc.narg('tsq')::text)
           OR similarity(unaccent(f.name), unaccent(sqlc.narg('raw')::text)) > 0.3
           OR word_similarity(unaccent(sqlc.narg('raw')::text), unaccent(array_to_string(f.local_names, ' '))) > 0.55)
      AND (sqlc.narg('category')::text IS NULL OR f.category IN (SELECT food_category_tree(sqlc.narg('category')::text)))
      AND (sqlc.narg('preparation_method')::text IS NULL OR f.preparation_method = sqlc.narg('preparation_method')::text)
      AND (sqlc.narg('attribute')::text IS NULL OR EXISTS (SELECT 1 FROM food_dietary_attributes a
            WHERE a.food_id = f.id AND a.attribute = sqlc.narg('attribute')::text AND a.value))
      AND (sqlc.narg('min_protein')::float8 IS NULL OR (f.has_core_nutrition AND f.protein_100g >= sqlc.narg('min_protein')::float8))
      AND (sqlc.narg('max_kcal')::float8 IS NULL OR (f.has_core_nutrition AND f.kcal_100g <= sqlc.narg('max_kcal')::float8))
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
    CASE WHEN sqlc.arg('sort')::text = 'newest' THEN s.created_at END DESC,
    s.name, s.id
LIMIT sqlc.arg('lim') OFFSET sqlc.arg('off');

-- name: PopularFoods :many
-- Foods most often accepted or eaten in plans over the last 90 days (see RefreshFoodPopularity). Only foods with real
-- usage are returned; nothing is promoted without data.
SELECT p.food_id, p.users
FROM food_popularity p JOIN foods f ON f.id = p.food_id
WHERE p.users > 0 AND f.status = 'active'
ORDER BY p.users DESC, p.food_id
LIMIT $1;

-- name: RefreshFoodPopularity :execrows
-- Counts distinct users, so no single account dominates. It does nothing while the last count is recent enough: the job
-- also runs each time the API starts, and counting reads every meal of the last 90 days.
INSERT INTO food_popularity (food_id, users, refreshed_at)
SELECT f.id, coalesce(c.users, 0), now()
FROM foods f
LEFT JOIN (
    SELECT eaten.food_id, count(*)::int AS users FROM (
        SELECT DISTINCT mi.food_id, m.user_id
        FROM meal_items mi JOIN meals m ON m.id = mi.meal_id
        WHERE m.created_at > now() - interval '90 days' AND (m.status = 'completed' OR m.review_status = 'accepted')
    ) eaten GROUP BY eaten.food_id
) c ON c.food_id = f.id
WHERE NOT EXISTS (SELECT 1 FROM food_popularity WHERE refreshed_at > sqlc.arg(fresh_after)::timestamptz)
ON CONFLICT (food_id) DO UPDATE SET users = EXCLUDED.users, refreshed_at = EXCLUDED.refreshed_at;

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
-- Every category with its active-food count, including all descendants.
SELECT c.slug, c.name, c.parent_slug, c.sort_order, c.description, c.image_url, c.is_active,
    (SELECT count(*) FROM foods f WHERE f.status = 'active' AND f.category IN (SELECT food_category_tree(c.slug)))::int AS count
FROM food_categories c
ORDER BY c.sort_order, c.slug;

-- name: ListCategoryNames :many
-- Cheap lookup (no counts) used to label foods and validate category slugs.
SELECT slug, name, parent_slug, is_active FROM food_categories ORDER BY sort_order, slug;

-- name: CountActiveFoodsInTree :one
SELECT count(*)::int FROM foods WHERE status = 'active' AND category IN (SELECT food_category_tree($1));

-- name: GetFoodCategory :one
SELECT * FROM food_categories WHERE slug = $1;

-- name: InsertFoodCategory :one
INSERT INTO food_categories (slug, name, parent_slug, sort_order, description, image_url, is_active)
VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *;

-- name: UpdateFoodCategory :one
UPDATE food_categories SET name = $2, parent_slug = $3, sort_order = $4, description = $5, image_url = $6,
    is_active = $7, updated_at = now()
WHERE slug = $1 RETURNING *;

-- name: CategoryDescendants :many
-- The category and every descendant (used to reject cycles when a parent changes).
SELECT food_category_tree($1)::text AS slug;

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
SELECT * FROM food_dietary_attributes WHERE food_id = ANY ($1::uuid[]) ORDER BY food_id, attribute;

-- name: ListEffectiveAllergens :many
-- A food's own allergen records plus those of its linked ingredient foods (via = the ingredient's name).
SELECT fa.food_id, fa.allergen, fa.presence, ''::text AS via FROM food_allergens fa WHERE fa.food_id = ANY ($1::uuid[])
UNION ALL
SELECT fi.food_id, ia.allergen, ia.presence, i.name AS via
FROM food_ingredients fi JOIN foods i ON i.id = fi.ingredient_food_id JOIN food_allergens ia ON ia.food_id = i.id
WHERE fi.food_id = ANY ($1::uuid[]);

-- name: ListFoodTranslations :many
SELECT * FROM food_translations WHERE food_id = $1 ORDER BY language_code, region NULLS FIRST;

-- name: DeleteFoodTranslations :exec
DELETE FROM food_translations WHERE food_id = $1;

-- name: InsertFoodTranslation :exec
INSERT INTO food_translations (food_id, language_code, region, display_name, alternative_names, notes)
VALUES ($1, $2, $3, $4, $5, $6);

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
INSERT INTO food_data_sources (slug, name, kind, publisher, version, url, licence, notes, attribution, access_date)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, kind = EXCLUDED.kind, publisher = EXCLUDED.publisher,
    version = EXCLUDED.version, url = EXCLUDED.url, licence = EXCLUDED.licence, notes = EXCLUDED.notes,
    attribution = EXCLUDED.attribution, access_date = EXCLUDED.access_date
RETURNING *;

-- name: InsertFoodCore :one
INSERT INTO foods (slug, name, local_names, category, country_code, description, food_type, cuisine, preparation_method,
    meal_roles, price_amount, price_currency, price_per_g, status, region, allergen_status, root_category,
    serving_size_g, serving_description, kcal_100g, protein_100g, carbs_100g, fat_100g, source_name, verification_status)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, food_category_root($4), 100, '100 g', 0, 0, 0, 0, '', 'incomplete')
RETURNING id;

-- name: UpdateFoodCore :exec
UPDATE foods SET slug = $2, name = $3, local_names = $4, category = $5, country_code = $6, description = $7,
    food_type = $8, cuisine = $9, preparation_method = $10, meal_roles = $11, price_amount = $12,
    price_currency = $13, price_per_g = $14, status = $15, region = $16, allergen_status = $17, updated_at = now()
WHERE id = $1;

-- name: SetFoodStatus :execrows
UPDATE foods SET status = $2, updated_at = now() WHERE id = $1;

-- name: DeleteFoodNutrients :exec
DELETE FROM food_nutrients WHERE food_id = $1;

-- name: UpsertFoodNutrient :exec
INSERT INTO food_nutrients (food_id, nutrient_code, amount, per_quantity, per_unit, basis, verification_status,
    data_source_id, source_reference, reviewed_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (food_id, nutrient_code) DO UPDATE SET amount = EXCLUDED.amount, per_quantity = EXCLUDED.per_quantity,
    per_unit = EXCLUDED.per_unit, basis = EXCLUDED.basis, verification_status = EXCLUDED.verification_status,
    data_source_id = EXCLUDED.data_source_id, source_reference = EXCLUDED.source_reference, reviewed_at = EXCLUDED.reviewed_at,
    updated_at = now();

-- name: DeleteFoodNutrient :execrows
DELETE FROM food_nutrients WHERE food_id = $1 AND nutrient_code = $2;

-- name: InsertFoodNutrient :exec
INSERT INTO food_nutrients (food_id, nutrient_code, amount, per_quantity, per_unit, basis, verification_status,
    data_source_id, source_reference, reviewed_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);

-- name: DeleteFoodServings :exec
DELETE FROM food_serving_sizes WHERE food_id = $1;

-- name: InsertFoodServing :exec
INSERT INTO food_serving_sizes (food_id, label, quantity, unit, grams, is_default, basis, verification_status,
    data_source_id, source_reference, sort_order, description, volume_ml)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13);

-- name: DeleteFoodAllergens :exec
DELETE FROM food_allergens WHERE food_id = $1;

-- name: InsertFoodAllergen :exec
INSERT INTO food_allergens (food_id, allergen, presence, notes, verification_status, data_source_id) VALUES ($1, $2, $3, $4, $5, $6);

-- name: DeleteFoodDietaryAttributes :exec
DELETE FROM food_dietary_attributes WHERE food_id = $1;

-- name: InsertFoodDietaryAttribute :exec
INSERT INTO food_dietary_attributes (food_id, attribute, value, basis, verification_status) VALUES ($1, $2, $3, $4, $5);

-- name: DeleteFoodIngredients :exec
DELETE FROM food_ingredients WHERE food_id = $1;

-- name: InsertFoodIngredient :exec
INSERT INTO food_ingredients (food_id, position, name, ingredient_food_id, grams_per_100g, notes, quantity, unit)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: ListDependentFoods :many
SELECT DISTINCT food_id FROM food_ingredients WHERE ingredient_food_id = $1 AND food_id <> $1;

-- name: DeleteFoodImages :exec
DELETE FROM food_images WHERE food_id = $1;

-- name: InsertFoodImage :exec
INSERT INTO food_images (food_id, url, alt_text, attribution, licence, is_primary, sort_order, image_type, source)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);

-- name: SetNutrientVerification :execrows
-- Review step for every measured value of a food. Estimates keep their status (table CHECK): they are replaced,
-- not promoted.
UPDATE food_nutrients SET verification_status = $2, reviewed_at = $3, updated_at = now()
WHERE food_id = $1 AND basis <> 'estimated';

-- name: SetEstimateReview :execrows
-- Records a review date (or a rejection) on a food's estimated values.
UPDATE food_nutrients SET verification_status = $2, reviewed_at = $3, updated_at = now()
WHERE food_id = $1 AND basis = 'estimated';

-- name: RefreshFoodSummary :exec
-- Recomputes the summary columns on foods from the normalised child tables (migrations 00003-00004). Rejected
-- values are ignored. Allergens include those of linked ingredient foods, so filters see ingredient allergens.
UPDATE foods f SET
    kcal_100g = COALESCE((SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'energy_kcal' AND verification_status <> 'rejected'), 0),
    protein_100g = COALESCE((SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'protein' AND verification_status <> 'rejected'), 0),
    carbs_100g = COALESCE((SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'carbohydrate' AND verification_status <> 'rejected'), 0),
    fat_100g = COALESCE((SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'fat' AND verification_status <> 'rejected'), 0),
    fiber_100g = (SELECT round(amount, 1) FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'fibre' AND verification_status <> 'rejected'),
    has_core_nutrition = (SELECT count(*) FROM food_nutrients WHERE food_id = f.id AND verification_status <> 'rejected'
        AND nutrient_code IN ('energy_kcal', 'protein', 'carbohydrate', 'fat')) = 4,
    verification_status = CASE
        WHEN (SELECT count(*) FROM food_nutrients WHERE food_id = f.id AND verification_status <> 'rejected'
              AND nutrient_code IN ('energy_kcal', 'protein', 'carbohydrate', 'fat')) < 4 THEN
            CASE WHEN EXISTS (SELECT 1 FROM food_nutrients WHERE food_id = f.id AND verification_status = 'rejected'
                              AND nutrient_code IN ('energy_kcal', 'protein', 'carbohydrate', 'fat')) THEN 'rejected' ELSE 'incomplete' END
        ELSE (SELECT CASE
            WHEN bool_or(verification_status = 'estimated') THEN 'estimated'
            WHEN bool_or(verification_status = 'unverified') THEN 'unverified'
            ELSE 'verified' END
            FROM food_nutrients WHERE food_id = f.id AND nutrient_code IN ('energy_kcal', 'protein', 'carbohydrate', 'fat'))
        END,
    source_name = COALESCE((SELECT s.name FROM food_nutrients fn JOIN food_data_sources s ON s.id = fn.data_source_id
        WHERE fn.food_id = f.id AND fn.nutrient_code = 'energy_kcal' AND fn.verification_status <> 'rejected'), 'No nutrition data yet'),
    source_reference = (SELECT source_reference FROM food_nutrients WHERE food_id = f.id AND nutrient_code = 'energy_kcal' AND verification_status <> 'rejected'),
    nutrition_reviewed_at = (SELECT max(reviewed_at) FROM food_nutrients WHERE food_id = f.id),
    local_names = COALESCE((SELECT array_agg(DISTINCT n ORDER BY n) FROM (
        SELECT unnest(t.alternative_names) AS n FROM food_translations t WHERE t.food_id = f.id
        UNION SELECT t.display_name FROM food_translations t WHERE t.food_id = f.id AND lower(t.display_name) <> lower(f.name)) names), '{}'),
    allergens = COALESCE((SELECT array_agg(DISTINCT a ORDER BY a) FROM (
        SELECT allergen AS a FROM food_allergens WHERE food_id = f.id
        UNION SELECT ia.allergen FROM food_ingredients fi JOIN food_allergens ia ON ia.food_id = fi.ingredient_food_id
        WHERE fi.food_id = f.id) al), '{}'),
    diet_tags = CASE
        WHEN EXISTS (SELECT 1 FROM food_dietary_attributes WHERE food_id = f.id AND attribute = 'vegan' AND value)
            THEN ARRAY['flexitarian', 'omnivore', 'other', 'pescatarian', 'vegan', 'vegetarian']
        WHEN EXISTS (SELECT 1 FROM food_dietary_attributes WHERE food_id = f.id AND attribute = 'vegetarian' AND value)
            THEN ARRAY['flexitarian', 'omnivore', 'other', 'pescatarian', 'vegetarian']
        WHEN EXISTS (SELECT 1 FROM food_dietary_attributes WHERE food_id = f.id AND attribute = 'pescatarian' AND value)
            THEN ARRAY['flexitarian', 'omnivore', 'other', 'pescatarian']
        ELSE ARRAY['flexitarian', 'omnivore', 'other'] END,
    ingredients = COALESCE((SELECT array_agg(name ORDER BY position) FROM food_ingredients WHERE food_id = f.id), '{}'),
    serving_size_g = COALESCE((SELECT grams FROM food_serving_sizes WHERE food_id = f.id AND is_default), 100),
    serving_description = COALESCE((SELECT label FROM food_serving_sizes WHERE food_id = f.id AND is_default), '100 g'),
    image_url = (SELECT url FROM food_images WHERE food_id = f.id AND is_primary),
    root_category = food_category_root(f.category),
    updated_at = now()
WHERE f.id = $1;

-- name: RefreshRootCategories :exec
-- After a category moves, every food in its subtree gets its new top-level category.
UPDATE foods SET root_category = food_category_root(category) WHERE category IN (SELECT food_category_tree($1));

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
INSERT INTO food_audit_log (food_id, actor_user_id, action, changes, entity, entity_key) VALUES ($1, $2, $3, $4, $5, $6);

-- name: ListEntityAudit :many
SELECT * FROM food_audit_log WHERE entity = $1 AND entity_key = $2 ORDER BY created_at DESC, id DESC LIMIT 100;

-- name: ListFoodAudit :many
SELECT * FROM food_audit_log WHERE food_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100;

-- name: SaveRecentSearch :exec
-- Saves the search and keeps the user's latest 20. The delete can't see the row saved beside it, so it keeps 19 others.
WITH saved AS (
    INSERT INTO user_food_searches (user_id, query, normalised) VALUES ($1, $2, $3)
    ON CONFLICT (user_id, normalised) DO UPDATE SET query = EXCLUDED.query, searched_at = now()
)
DELETE FROM user_food_searches u WHERE u.user_id = $1 AND u.normalised <> $3 AND u.normalised NOT IN (
    SELECT o.normalised FROM user_food_searches o WHERE o.user_id = $1 AND o.normalised <> $3 ORDER BY o.searched_at DESC LIMIT 19);

-- name: ListRecentSearches :many
SELECT query, searched_at FROM user_food_searches WHERE user_id = $1 ORDER BY searched_at DESC LIMIT $2;

-- name: ClearRecentSearches :exec
DELETE FROM user_food_searches WHERE user_id = $1;

-- name: GetUserRole :one
SELECT role FROM users WHERE id = $1;

-- name: SetUserRoleByEmail :execrows
UPDATE users SET role = $2, updated_at = now() WHERE email = $1;

-- name: ListFavouriteFoods :many
SELECT f.id, u.created_at AS favourited_at, count(*) OVER ()::int AS total
FROM user_favourite_foods u JOIN foods f ON f.id = u.food_id
WHERE u.user_id = $1 AND f.status = 'active'
ORDER BY u.created_at DESC, f.id
LIMIT $2 OFFSET $3;

-- name: ListFavouriteFoodIDs :many
SELECT food_id FROM user_favourite_foods WHERE user_id = $1 ORDER BY created_at, food_id;

-- name: AddFavouriteFood :execrows
INSERT INTO user_favourite_foods (user_id, food_id) VALUES ($1, $2) ON CONFLICT (user_id, food_id) DO NOTHING;

-- name: RemoveFavouriteFood :execrows
DELETE FROM user_favourite_foods WHERE user_id = $1 AND food_id = $2;

-- name: ClearFavouriteFoods :exec
DELETE FROM user_favourite_foods WHERE user_id = $1;

-- name: CountFavouriteFoods :one
SELECT count(*)::int FROM user_favourite_foods WHERE user_id = $1;

-- name: IsFavouriteFood :one
SELECT EXISTS (SELECT 1 FROM user_favourite_foods WHERE user_id = $1 AND food_id = $2);

-- name: CreateImportJob :one
INSERT INTO food_import_jobs (created_by, format, mode, filename, payload) VALUES ($1, $2, $3, $4, $5)
RETURNING id, created_by, format, mode, filename, status, total, created, updated, skipped, failed, error, created_at, started_at, finished_at;

-- name: ClaimImportJob :one
-- Takes the oldest queued job; SKIP LOCKED lets several workers run without picking the same job.
UPDATE food_import_jobs SET status = 'running', started_at = now()
WHERE id = (SELECT id FROM food_import_jobs WHERE status = 'queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
RETURNING *;

-- name: FinishImportJob :exec
UPDATE food_import_jobs SET status = $2, total = $3, created = $4, updated = $5, skipped = $6, failed = $7, error = $8,
    payload = NULL, finished_at = now()
WHERE id = $1;

-- name: GetImportJob :one
SELECT id, created_by, format, mode, filename, status, total, created, updated, skipped, failed, error, created_at, started_at, finished_at
FROM food_import_jobs WHERE id = $1;

-- name: ListImportJobs :many
SELECT id, created_by, format, mode, filename, status, total, created, updated, skipped, failed, error, created_at, started_at, finished_at
FROM food_import_jobs ORDER BY created_at DESC LIMIT $1;

-- name: InsertImportError :exec
INSERT INTO food_import_errors (job_id, record, slug, outcome, field, message) VALUES ($1, $2, $3, $4, $5, $6);

-- name: ListImportErrors :many
SELECT * FROM food_import_errors WHERE job_id = $1 ORDER BY record, id LIMIT 1000;

-- name: RequeueStaleImports :execrows
-- A job left running by a crashed worker goes back to the queue after 30 minutes.
UPDATE food_import_jobs SET status = 'queued', started_at = NULL
WHERE status = 'running' AND started_at < now() - interval '30 minutes' AND payload IS NOT NULL;

-- name: CatalogueQualityReport :one
-- Counts used by the admin data-quality view and the import report.
SELECT
    count(*) FILTER (WHERE status = 'active')::int AS active,
    count(*) FILTER (WHERE status = 'active' AND verification_status = 'verified')::int AS verified,
    count(*) FILTER (WHERE status = 'active' AND verification_status = 'estimated')::int AS estimated,
    count(*) FILTER (WHERE status = 'active' AND verification_status = 'unverified')::int AS unverified,
    count(*) FILTER (WHERE status = 'active' AND verification_status = 'incomplete')::int AS incomplete,
    count(*) FILTER (WHERE status = 'active' AND verification_status = 'rejected')::int AS rejected,
    count(*) FILTER (WHERE status = 'active' AND allergen_status = 'incomplete')::int AS allergens_incomplete,
    count(*) FILTER (WHERE status = 'archived')::int AS archived
FROM foods;

-- name: WasCreatedByImport :one
-- Imports may only update foods that an import created; curated (seed or admin-edited) records are kept separate.
SELECT (EXISTS (SELECT 1 FROM food_audit_log a WHERE a.food_id = sqlc.arg(food_id)::uuid AND a.action = 'import_create')
    AND NOT EXISTS (SELECT 1 FROM food_audit_log a WHERE a.food_id = sqlc.arg(food_id)::uuid
        AND a.action NOT IN ('import_create', 'import_update', 'status')))::bool AS imported;

-- name: FindSameNameFood :one
-- A different food with the same name, category, preparation method and region is a likely duplicate.
SELECT slug FROM foods
WHERE lower(name) = lower(sqlc.arg(name)) AND category = sqlc.arg(category) AND slug <> sqlc.arg(slug)
    AND preparation_method IS NOT DISTINCT FROM sqlc.narg(preparation_method)
    AND region IS NOT DISTINCT FROM sqlc.narg(region)
LIMIT 1;

-- name: ListNutrientAmounts :many
-- One nutrient per 100 g for several foods (mass-based reference amounts only; rejected values are left out).
SELECT food_id, (amount * 100 / per_quantity)::float8 AS per_100g
FROM food_nutrients
WHERE food_id = ANY (sqlc.arg(food_ids)::uuid[]) AND nutrient_code = sqlc.arg(nutrient_code)
    AND per_unit = 'g' AND verification_status <> 'rejected';

-- name: ListQualityIssues :many
-- Data-quality findings on active foods for the admin view (the import and edit paths validate the rest).
SELECT q.slug, q.issue FROM (
    SELECT f.slug, 'no_core_nutrition'::text AS issue FROM foods f WHERE f.status = 'active' AND NOT f.has_core_nutrition
    UNION ALL
    SELECT f.slug, 'no_servings' FROM foods f WHERE f.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM food_serving_sizes s WHERE s.food_id = f.id)
    UNION ALL
    SELECT f.slug, 'allergens_incomplete' FROM foods f WHERE f.status = 'active' AND f.allergen_status = 'incomplete'
    UNION ALL
    SELECT DISTINCT f.slug, 'archived_ingredient' FROM foods f JOIN food_ingredients fi ON fi.food_id = f.id
        JOIN foods i ON i.id = fi.ingredient_food_id WHERE f.status = 'active' AND i.status <> 'active'
    UNION ALL
    SELECT f.slug, 'inactive_category' FROM foods f JOIN food_categories c ON c.slug = f.category
        WHERE f.status = 'active' AND NOT c.is_active

) q ORDER BY q.issue, q.slug LIMIT 1000;
