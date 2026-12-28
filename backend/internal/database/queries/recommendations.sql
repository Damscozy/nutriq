-- name: InsertRecommendationFeedback :one
INSERT INTO recommendation_feedback (user_id, food_id, signal, alternative_food_id, slot)
VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: ListRecommendationFeedback :many
SELECT * FROM recommendation_feedback WHERE user_id = $1 AND created_at > $2 ORDER BY created_at DESC LIMIT 500;

-- name: DeleteRecommendationFeedback :execrows
DELETE FROM recommendation_feedback WHERE id = $1 AND user_id = $2;

-- name: AdjustInferredPreference :exec
INSERT INTO inferred_preferences (user_id, dimension, key, score, evidence_count)
VALUES ($1, $2, $3, $4, 1)
ON CONFLICT (user_id, dimension, key) DO UPDATE SET
    score = greatest(-5, least(5, inferred_preferences.score + EXCLUDED.score)),
    evidence_count = inferred_preferences.evidence_count + 1,
    updated_at = now();

-- name: ListInferredPreferences :many
SELECT * FROM inferred_preferences WHERE user_id = $1 ORDER BY abs(score) DESC, dimension, key;

-- name: SetInferredPreferenceStatus :one
UPDATE inferred_preferences SET status = $4, updated_at = now()
WHERE user_id = $1 AND dimension = $2 AND key = $3
RETURNING *;

-- name: DeleteInferredPreferences :exec
DELETE FROM inferred_preferences WHERE user_id = $1;

-- name: DeleteAllRecommendationFeedback :exec
DELETE FROM recommendation_feedback WHERE user_id = $1;

-- name: RecentlyEatenFoodIDs :many
SELECT DISTINCT mi.food_id FROM meal_items mi JOIN meals m ON m.id = mi.meal_id
WHERE m.user_id = $1 AND m.status = 'completed' AND m.date >= $2;
