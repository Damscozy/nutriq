-- +goose Up
-- One flag per festive look (docs/seasons.md). All start off; turn one on with PATCH /admin/flags/{key} {"enabled": true}.
INSERT INTO feature_flags (key, description, rollout_percentage, countries) VALUES
    ('season.new_year', 'Festive app icon and widget: New Year', 100, '{}'),
    ('season.christmas', 'Festive app icon and widget: Christmas', 100, '{}'),
    ('season.valentines', 'Festive app icon and widget: Valentine''s', 100, '{}'),
    ('season.ramadan', 'Festive app icon and widget: Ramadan', 100, '{}'),
    ('season.eid', 'Festive app icon and widget: Eid', 100, '{}'),
    ('season.easter', 'Festive app icon and widget: Easter', 100, '{}'),
    ('season.independence', 'Festive app icon and widget: Nigerian Independence Day', 100, '{NG}')
ON CONFLICT (key) DO NOTHING;

-- +goose Down
DELETE FROM feature_flags WHERE key IN ('season.new_year', 'season.christmas', 'season.valentines', 'season.ramadan',
    'season.eid', 'season.easter', 'season.independence');
