-- name: SearchFoods :many
SELECT * FROM foods
WHERE (sqlc.narg('q')::text IS NULL
        OR name ILIKE '%' || sqlc.narg('q')::text || '%'
        OR EXISTS (SELECT 1 FROM unnest(local_names) ln WHERE ln ILIKE '%' || sqlc.narg('q')::text || '%')
        OR similarity(name, sqlc.narg('q')::text) > 0.3)
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category')::text)
  AND (sqlc.narg('diet')::text IS NULL OR sqlc.narg('diet')::text = ANY (diet_tags))
  AND (sqlc.narg('country')::text IS NULL OR country_code = sqlc.narg('country')::text)
  AND (cardinality(sqlc.arg('exclude_allergens')::text[]) = 0 OR NOT (allergens && sqlc.arg('exclude_allergens')::text[]))
  AND (cardinality(sqlc.arg('ids')::uuid[]) = 0 OR id = ANY (sqlc.arg('ids')::uuid[]))
  AND (sqlc.narg('after_name')::text IS NULL OR (name, id) > (sqlc.narg('after_name')::text, sqlc.narg('after_id')::uuid))
ORDER BY name, id
LIMIT sqlc.arg('lim');

-- name: GetFood :one
SELECT * FROM foods WHERE id = $1;

-- name: GetFoodsByIDs :many
SELECT * FROM foods WHERE id = ANY ($1::uuid[]);

-- name: ListAllFoods :many
SELECT * FROM foods ORDER BY name;

-- name: FoodCategories :many
SELECT category, count(*)::int AS count FROM foods GROUP BY category ORDER BY category;

-- name: UpsertFood :one
INSERT INTO foods (
    slug, name, local_names, category, country_code, image_url, description, ingredients, serving_size_g,
    serving_description, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, diet_tags, allergens, meal_roles,
    price_amount, price_currency, price_per_g, source_name, source_reference, verification_status
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
ON CONFLICT (slug) DO UPDATE SET
    name = EXCLUDED.name, local_names = EXCLUDED.local_names, category = EXCLUDED.category,
    country_code = EXCLUDED.country_code, image_url = EXCLUDED.image_url, description = EXCLUDED.description,
    ingredients = EXCLUDED.ingredients, serving_size_g = EXCLUDED.serving_size_g,
    serving_description = EXCLUDED.serving_description, kcal_100g = EXCLUDED.kcal_100g,
    protein_100g = EXCLUDED.protein_100g, carbs_100g = EXCLUDED.carbs_100g, fat_100g = EXCLUDED.fat_100g,
    fiber_100g = EXCLUDED.fiber_100g, diet_tags = EXCLUDED.diet_tags, allergens = EXCLUDED.allergens,
    meal_roles = EXCLUDED.meal_roles, price_amount = EXCLUDED.price_amount, price_currency = EXCLUDED.price_currency,
    price_per_g = EXCLUDED.price_per_g, source_name = EXCLUDED.source_name, source_reference = EXCLUDED.source_reference,
    verification_status = EXCLUDED.verification_status, updated_at = now()
RETURNING *;
