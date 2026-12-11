-- +goose Up
-- Phase 11: supported countries, currencies and regional defaults (docs/internationalisation.md,
-- docs/regional-configuration.md). Configuration only: nothing here rewrites stored money or historical records.

-- 1. Currencies. minor_unit is the ISO 4217 exponent; money is stored as integer minor units with a currency.
CREATE TABLE currencies (
    code        text PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
    name        text NOT NULL,
    symbol      text NOT NULL,
    minor_unit  smallint NOT NULL CHECK (minor_unit BETWEEN 0 AND 4),
    enabled     boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO currencies (code, name, symbol, minor_unit) VALUES
    ('NGN', 'Nigerian naira', '₦', 2),
    ('GHS', 'Ghanaian cedi', 'GH₵', 2),
    ('KES', 'Kenyan shilling', 'KSh', 2),
    ('ZAR', 'South African rand', 'R', 2),
    ('GBP', 'Pound sterling', '£', 2),
    ('USD', 'US dollar', '$', 2),
    ('CAD', 'Canadian dollar', 'CA$', 2);

-- 2. Regions (one per country). status: active = fully supported, beta = selectable with a notice that local
--    food coverage is limited, disabled = hidden and rejected on profile updates (existing profiles keep it).
--    food_coverage describes the curated catalogue for that country; it never implies nutrition values exist.
CREATE TABLE regions (
    country_code         text PRIMARY KEY CHECK (country_code ~ '^[A-Z]{2}$'),
    name                 text NOT NULL,
    default_currency     text NOT NULL REFERENCES currencies (code),
    default_language     text NOT NULL,
    supported_languages  text[] NOT NULL CHECK (cardinality(supported_languages) > 0),
    default_timezone     text NOT NULL,
    measurement_system   text NOT NULL CHECK (measurement_system IN ('metric', 'imperial')),
    date_format          text NOT NULL CHECK (date_format IN ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'YYYY/MM/DD')),
    first_day_of_week    smallint NOT NULL CHECK (first_day_of_week BETWEEN 0 AND 6),
    status               text NOT NULL DEFAULT 'beta' CHECK (status IN ('active', 'beta', 'disabled')),
    food_coverage        text NOT NULL DEFAULT 'none' CHECK (food_coverage IN ('curated', 'partial', 'none')),
    sort_order           int NOT NULL DEFAULT 100,
    updated_by           uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    CHECK (default_language = ANY (supported_languages))
);
-- The app UI is English only for now, so each region lists its English locale. Other languages are added here once
-- reviewed translations exist (docs/internationalisation.md).
INSERT INTO regions (country_code, name, default_currency, default_language, supported_languages, default_timezone,
                     measurement_system, date_format, first_day_of_week, status, food_coverage, sort_order) VALUES
    ('NG', 'Nigeria', 'NGN', 'en-NG', '{en-NG}', 'Africa/Lagos', 'metric', 'DD/MM/YYYY', 1, 'active', 'curated', 10),
    ('GH', 'Ghana', 'GHS', 'en-GH', '{en-GH}', 'Africa/Accra', 'metric', 'DD/MM/YYYY', 1, 'beta', 'none', 20),
    ('KE', 'Kenya', 'KES', 'en-KE', '{en-KE}', 'Africa/Nairobi', 'metric', 'DD/MM/YYYY', 1, 'beta', 'none', 30),
    ('ZA', 'South Africa', 'ZAR', 'en-ZA', '{en-ZA}', 'Africa/Johannesburg', 'metric', 'YYYY/MM/DD', 1, 'beta', 'none', 40),
    ('GB', 'United Kingdom', 'GBP', 'en-GB', '{en-GB}', 'Europe/London', 'metric', 'DD/MM/YYYY', 1, 'beta', 'partial', 50),
    ('US', 'United States', 'USD', 'en-US', '{en-US}', 'America/New_York', 'imperial', 'MM/DD/YYYY', 0, 'beta', 'partial', 60),
    ('CA', 'Canada', 'CAD', 'en-CA', '{en-CA}', 'America/Toronto', 'metric', 'YYYY-MM-DD', 0, 'beta', 'partial', 70);

-- 3. Every admin change to a region or currency is audited.
CREATE TABLE region_audit_log (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    entity         text NOT NULL CHECK (entity IN ('region', 'currency')),
    entity_key     text NOT NULL,
    actor_user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
    changes        jsonb NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX region_audit_log_entity_idx ON region_audit_log (entity, entity_key, created_at DESC);

-- 4. Per-user display preferences. NULL date_format means "use the region's".
ALTER TABLE profiles
    ADD COLUMN volume_unit text NOT NULL DEFAULT 'ml' CHECK (volume_unit IN ('ml', 'fl_oz')),
    ADD COLUMN date_format text CHECK (date_format IN ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'YYYY/MM/DD'));

-- +goose Down
ALTER TABLE profiles DROP COLUMN date_format, DROP COLUMN volume_unit;
DROP TABLE region_audit_log, regions, currencies;
