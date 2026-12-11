# Recommendation engine

Phase 11, slice 5. Code: `services/api/internal/recommendations` (pure ranking in `engine.go`, data loading in
`service.go`), migration `00010_recommendations.sql`, mobile `src/features/recommendations`.

The engine suggests catalogue foods for a meal and says why. It is deterministic and rule based: no model, no
third-party service, and no nutrition values of its own. It reuses the existing eligibility checker
(`internal/eligibility`) for safety and only reorders what that checker allows.

## Order of work

1. **Slot.** `breakfast` keeps foods with the `breakfast` meal role, `lunch` and `dinner` keep `base`, `protein`,
   `soup` and `side`, `snack` keeps `snack`. No slot means every food.
2. **Data quality.** Foods whose verification status is `rejected` or `incomplete` are skipped.
3. **Safety.** Only foods the eligibility checker marks `eligible` pass. `excluded`, `requires_review` and
   `insufficient_data` are counted in `filtered.safety` and never suggested. A user with a severe allergy and foods
   whose allergen data is only `derived` or `incomplete` will therefore see few suggestions. This is by design: the
   app says how many foods were left out for safety rather than guessing.
4. **Explicit dislikes.** Foods on the profile's disliked list, or given a `dislike` reaction in the last 180 days,
   are counted in `filtered.disliked`.
5. **Temporary hides.** `not_interested` hides a food for 30 days and `unavailable_locally` for 90 days
   (`filtered.feedback`).
6. **Score.** Everything left is scored. Each point comes with a reason, so the reasons always add up to the score.
   Ties sort by name, so results are stable.

## Weights

| Reason code | When | Points |
| --- | --- | --- |
| `FAVOURITE` | Saved as a favourite | +3 |
| `LIKED` | `like` reaction in the last 180 days | +2 |
| `PREFERRED_ALTERNATIVE` | Picked instead of another suggestion | +1.5 |
| `INFERRED_CATEGORY` / `INFERRED_CUISINE` | Learned preference, see below | −2 to +2 |
| `LOCAL` | Food's country is the user's country | +1 |
| `VERIFIED_DATA` | Nutrition values verified | +0.5 |
| `TOO_EXPENSIVE` | Reaction in the last 180 days | −2 |
| `TOO_DIFFICULT` | Reaction in the last 180 days | −1 |
| `PORTION_REPORTED` | `incorrect_portion` in the last 180 days | −0.5 |
| `EATEN_RECENTLY` | `eaten_recently` in the last 14 days | −1.5 |
| `IN_RECENT_MEALS` | In a completed meal in the last 3 days (when not already `EATEN_RECENTLY`) | −1 |

Only the latest reaction of each kind per food counts, so tapping the same reaction twice does not double it.

## Learned preferences

Reactions also nudge an inferred score for the food's root category and its cuisine, kept in
`inferred_preferences` (score clamped to −5..+5, with an evidence count):

- `like` +1, `dislike` −1, `not_interested` −0.5
- `preferred_alternative`: −0.5 for the original food's groups, +1 for the alternative's

The ranking uses half the score, capped at ±2. A preference the user **confirms** counts double (still capped); one
they **reject** is ignored but kept, so later reactions do not bring it back silently. Reactions never edit the
profile: the explicit disliked list changes only when the user edits it.

Users see and manage this in the app at Profile → Food suggestions → "What we have learned about you"
(`GET/PATCH /recommendations/preferences`). "Clear personalisation" (`DELETE /recommendations/preferences?include_feedback=true`)
deletes learned preferences and every reaction; the profile stays as it is.

## Privacy

- All data is per user and every query filters by the caller's id. A user can only list or delete their own
  reactions.
- Reactions are not analytics events and are not shared. The account export and account deletion cover them
  (foreign keys cascade on user delete).
- No allergies, conditions or other health details are written to logs.

## Not built yet

- Meal-plan generation still uses its own selection. Wiring these scores into plan generation and adaptive
  planning is a later slice, and approved plans will never be changed silently.
- No price data exists, so `too_expensive` is the only cost signal.
- Regional foods for GH, KE, ZA, GB, US and CA are not in the catalogue yet, so `LOCAL` mostly helps Nigerian users.
