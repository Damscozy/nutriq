# Internationalisation

Phase 11, slice 1. How NutriQ handles countries, currencies, languages, dates and units.

## What is supported
| Country | Currency | Default locale | Units | Date format | Status | Local foods |
|---|---|---|---|---|---|---|
| Nigeria (NG) | NGN | en-NG | metric | DD/MM/YYYY | active | curated |
| Ghana (GH) | GHS | en-GH | metric | DD/MM/YYYY | beta | none yet |
| Kenya (KE) | KES | en-KE | metric | DD/MM/YYYY | beta | none yet |
| South Africa (ZA) | ZAR | en-ZA | metric | YYYY/MM/DD | beta | none yet |
| United Kingdom (GB) | GBP | en-GB | metric | DD/MM/YYYY | beta | partial (FDC) |
| United States (US) | USD | en-US | imperial | MM/DD/YYYY | beta | partial (FDC) |
| Canada (CA) | CAD | en-CA | metric | YYYY-MM-DD | beta | partial (FDC) |

The values live in the `regions` and `currencies` tables (migration 00006) and are served by `GET /regions`.
Admins change them through `/admin/regions` (see regional-configuration.md). Nothing is hard-coded in the app.

## Money
- Amounts that represent payments are integer minor units plus an ISO 4217 code (`subscription_transactions`).
  `currencies.minor_unit` is the exponent. `regions.ParseMinor` / `FormatMinor` (Go) and `formatMinor` (app)
  convert without floating-point rounding.
- There is no FX conversion. Changing a user's currency never rewrites stored amounts. The app warns that a
  budget amount is not converted when the user switches currency.
- Profile budgets (`profiles.budget_amount`) are user estimates, stored as `numeric(12,2)` with the profile's currency.

## Language
The app UI is English only. Each region lists its English locale (`en-NG`, `en-GH`, ...). The locale drives number,
currency and date formatting through `Intl`. Other languages (for example `sw-KE`, `fr-CA`) are added to a region's
`supported_languages` only once reviewed translations exist; machine translations of nutrition or allergy text are
not acceptable. Food names already support per-language, per-region aliases in `food_translations` (Phase 3).

## Units
- Weight `kg | lb` and height `cm | ft_in` (profile, since Phase 2). Stored canonically in kg and cm.
- Water `volume_unit = ml | fl_oz` (new). Hydration is always stored in ml; fl oz is display only (US fl oz, 29.5735 ml).
- A region's `measurement_system` only suggests defaults when the user switches country. The user decides.

## Dates
`profiles.date_format` overrides the region's `date_format`; `null` follows the region. Stored dates stay ISO 8601.
Timezones stay per user (`profiles.timezone`, from the device); changing country never changes the timezone.

## Regional foods
The brief lists dishes such as waakye, banku, kenkey, ugali, sukuma wiki, pap and chakalaka. They are **not** added
yet: no verified or properly estimated nutrition source has been reviewed for them, and NutriQ does not invent
nutrition values (ADR-007). They go through the normal catalogue import and review process (`/admin/foods/import`)
with their source and verification status. `regions.food_coverage` tells users how complete local coverage is.

## Not done yet
- Translated UI strings and an i18n string catalogue.
- Regional food data for GH, KE and ZA.
- Showing hydration in fl oz on every hydration screen (the setting is stored and the formatter exists).
