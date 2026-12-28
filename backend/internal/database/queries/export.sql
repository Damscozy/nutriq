-- name: ExportUserData :one
SELECT json_build_object(
    'meal_plans', COALESCE((SELECT json_agg(p ORDER BY p.created_at) FROM (
        SELECT mp.id, mp.title, mp.status, mp.period, mp.start_date, mp.end_date, mp.source, mp.created_at, mp.activated_at,
               COALESCE((SELECT json_agg(json_build_object('id', m.id, 'date', m.date, 'slot', m.slot, 'scheduled_time', m.scheduled_time,
                   'name', m.name, 'status', m.status, 'completed_at', m.completed_at,
                   'items', COALESCE((SELECT json_agg(json_build_object('food_id', mi.food_id, 'grams', mi.grams)) FROM meal_items mi WHERE mi.meal_id = m.id), '[]'::json)
               ) ORDER BY m.date, m.scheduled_time) FROM meals m WHERE m.plan_id = mp.id), '[]'::json) AS meals
        FROM meal_plans mp WHERE mp.user_id = $1) p), '[]'::json),
    'hydration_entries', COALESCE((SELECT json_agg(json_build_object('id', h.id, 'amount_ml', h.amount_ml, 'logged_at', h.logged_at) ORDER BY h.logged_at)
        FROM hydration_entries h WHERE h.user_id = $1), '[]'::json),
    'body_measurements', COALESCE((SELECT json_agg(json_build_object('id', w.id, 'weight_kg', w.weight_kg, 'height_cm', w.height_cm,
        'target_weight_kg', w.target_weight_kg, 'source', w.source, 'recorded_at', w.recorded_at, 'note', w.note) ORDER BY w.recorded_at)
        FROM body_measurements w WHERE w.user_id = $1), '[]'::json),
    'consents', COALESCE((SELECT json_agg(json_build_object('document', c.document, 'version', c.version, 'source', c.source,
        'accepted_at', c.accepted_at) ORDER BY c.accepted_at) FROM user_consents c WHERE c.user_id = $1), '[]'::json),
    'message_preferences', (SELECT json_build_object('news_push', mp.news_push, 'news_email', mp.news_email, 'updated_at', mp.updated_at)
        FROM message_preferences mp WHERE mp.user_id = $1),
    'profile_changes', COALESCE((SELECT json_agg(json_build_object('section', l.section, 'fields', l.fields, 'source', l.source,
        'changed_at', l.changed_at) ORDER BY l.changed_at) FROM profile_change_log l WHERE l.user_id = $1), '[]'::json),
    'conversations', COALESCE((SELECT json_agg(json_build_object('id', c.id, 'title', c.title, 'created_at', c.created_at,
        'messages', COALESCE((SELECT json_agg(json_build_object('role', cm.role, 'content', cm.content, 'created_at', cm.created_at) ORDER BY cm.created_at)
            FROM chat_messages cm WHERE cm.conversation_id = c.id), '[]'::json)) ORDER BY c.created_at)
        FROM conversations c WHERE c.user_id = $1), '[]'::json),
    'feedback', COALESCE((SELECT json_agg(json_build_object('id', f.id, 'kind', f.kind, 'rating', f.rating, 'area', f.area,
        'message', f.message, 'food_id', f.food_id, 'correction', f.correction, 'status', f.status,
        'resolution_note', f.resolution_note, 'created_at', f.created_at) ORDER BY f.created_at)
        FROM feedback f WHERE f.user_id = $1), '[]'::json),
    'recommendation_feedback', COALESCE((SELECT json_agg(json_build_object('food_id', r.food_id, 'signal', r.signal,
        'alternative_food_id', r.alternative_food_id, 'slot', r.slot, 'created_at', r.created_at) ORDER BY r.created_at)
        FROM recommendation_feedback r WHERE r.user_id = $1), '[]'::json),
    'inferred_preferences', COALESCE((SELECT json_agg(json_build_object('dimension', ip.dimension, 'key', ip.key,
        'score', ip.score, 'evidence_count', ip.evidence_count, 'status', ip.status, 'updated_at', ip.updated_at) ORDER BY ip.dimension, ip.key)
        FROM inferred_preferences ip WHERE ip.user_id = $1), '[]'::json),
    'household', (SELECT json_build_object('name', hh.name, 'role', hm.role, 'display_name', hm.display_name,
        'share_food_safety', hm.share_food_safety, 'joined_at', hm.joined_at)
        FROM household_members hm JOIN households hh ON hh.id = hm.household_id WHERE hm.user_id = $1)
)::jsonb AS data;
