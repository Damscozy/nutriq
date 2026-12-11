# Experimentation (A/B tests)

Phase 11. Same package as feature flags (`internal/experiments`).

## Lifecycle
`draft → running ⇄ paused → completed`, and `running | paused | completed → rolled_back`.
- **draft**: editable; not served to users.
- **running**: eligible users are enrolled on their first `GET /flags` and the assignment is stored
  (`experiment_assignments`), so it never changes for them.
- **paused**: nobody new is enrolled; enrolled users keep their variant; no exposures or conversions are recorded.
- **completed**: everyone gets `winning_variant`.
- **rolled_back**: everyone gets `control`, immediately.

Variants, weights, allocation, targeting and metrics can only change while `draft` (409 otherwise): changing them
mid-run would bias results. Name and hypothesis can always change. Every change and transition is audited.

## Assignment
- Targeting by environment, country and tier, as for flags.
- `allocation_percentage` decides who is enrolled (`Bucket("exp-alloc:" + key)`); others see `control` and are not counted.
- Variant from weights (must include `control`, 2–5 variants, weights sum to 100) using an independent bucket
  (`Bucket("exp-variant:" + key)`).

## Exposure and conversions
- The app calls `useExperiment(key, exposeWhen)`; when the user actually sees the experience it sends
  `POST /experiments/{key}/exposures` once per session. Only enrolled users of running experiments are recorded.
- `POST /experiments/{key}/conversions { metric, value?, idempotency_key }`. The metric must be the primary metric or a
  guardrail metric declared on the experiment. Duplicate idempotency keys are ignored.
- Metrics are product events (for example `trial_started`, `paywall_dismissed`). **Never** health data such as
  weight, allergies or intake values.

## Results
`GET /admin/experiments/{key}/results`: per variant `assigned`, `exposed`, and per metric `converted_users`,
`total_value` and `conversion_rate` (converted exposed users ÷ exposed users). Only conversions from exposed users
count. No statistical significance is computed yet; read results with care and decide sample sizes before starting.

## Not done yet
- Significance testing and automatic guardrail alerts.
- An admin web UI (roadmap Phase 9).
- Linking exposures to the product analytics pipeline (Phase 11 slice 3).
