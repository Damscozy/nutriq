# Data governance

How NutriQ keeps personal, health and business data apart (Phase 11). Applies to every new feature.

## Data classes
| Class | Examples | Where | Who can read |
|---|---|---|---|
| Health and nutrition records | profile measurements, allergies, restrictions, meals, water, weight, plans, AI chats | core tables keyed by `user_id` | the user (own records only); support tooling only with a legal basis |
| Account and billing | email, name, subscription state, store transactions | `users`, `subscriptions*` | the user; admins for support |
| Product analytics | usage events, daily activity | `analytics_*`, keyed by pseudonymous `subject_id` | `admin`, `analyst` (aggregates only) |
| Server health | counts per endpoint and outside service, failure codes, request numbers | `health_*`, no link to a person, kept 30 days | `admin` |
| Configuration | regions, currencies, flags, experiments | config tables, audited | `admin` |

## Rules
1. Analytics never contains health data. The event catalogue is closed and values are identifiers only
   (docs/product-analytics.md). Experiment metrics are product metrics, never health outcomes.
2. Admin reports return aggregates. Breakdowns by country hide groups smaller than 5.
3. Users can opt out of analytics (deletes collected events) and delete their account (deletes everything,
   including analytics, by cascade). `GET /me/export` returns the user's own records.
4. Configuration changes (regions, currencies, flags, experiments) are written to audit logs with the actor.
5. Roles are checked in the database on every admin request, never taken from the token.
6. Logs never contain tokens, passwords, allergies or event payloads.
7. Raw analytics are purged after `ANALYTICS_RETENTION_DAYS` (default 395).
8. Money is integer minor units with an ISO currency; historical payments are never rewritten.

## Adding data collection
Before adding a table, event, property or integration: name its class, its owner and its retention period; confirm
it does not mix health data into analytics; add deletion on account delete; document it here.
