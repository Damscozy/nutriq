#!/usr/bin/env bash
# End-to-end smoke test against a running NutriQ API (development config with the DEV MAILER).
#
#   API_URL=http://localhost:8080/api/v1 API_LOG=/path/to/api.log ./infrastructure/scripts/smoke.sh
#
# API_LOG must be the API's log output: the DEV MAILER prints verification codes there. The script creates a
# throwaway user, walks the main journey (sign-up, verify, onboarding, plan, meals, water, weight, progress,
# reminders, export) and deletes the account at the end. Needs curl and jq.
set -euo pipefail

API_URL=${API_URL:-http://localhost:8080/api/v1}
API_LOG=${API_LOG:?set API_LOG to the API log file (the DEV MAILER prints codes there)}
EMAIL="smoke+$(date +%s)$RANDOM@example.com"
PASSWORD="smoke-$(openssl rand -hex 8)"
TOKEN=""
STEP=0

pass() { STEP=$((STEP + 1)); printf '  ✓ %2d %s\n' "$STEP" "$1"; }
fail() { printf '  ✗ %s\n' "$1" >&2; [ -n "${BODY:-}" ] && printf '    %s\n' "$BODY" >&2; exit 1; }

# call METHOD PATH [JSON] -> sets STATUS and BODY
call() {
  local args=(-sS -o /tmp/smoke.body -w '%{http_code}' -X "$1" "$API_URL$2" -H 'Accept: application/json')
  [ -n "$TOKEN" ] && args+=(-H "Authorization: Bearer $TOKEN")
  [ $# -ge 3 ] && args+=(-H 'Content-Type: application/json' --data "$3")
  STATUS=$(curl "${args[@]}")
  BODY=$(cat /tmp/smoke.body)
}
expect() { [ "$STATUS" = "$1" ] || fail "$2: expected HTTP $1, got $STATUS"; pass "$2"; }
jqb() { jq -r "$1" <<<"$BODY"; }
uuid() { cat /proc/sys/kernel/random/uuid 2>/dev/null || uuidgen | tr 'A-Z' 'a-z'; }
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

echo "NutriQ smoke test → $API_URL"

STATUS=$(curl -sS -o /tmp/smoke.body -w '%{http_code}' "${API_URL%/api/v1}/healthz"); BODY=$(cat /tmp/smoke.body); expect 200 "health"

call POST /auth/signup "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"first_name\":\"Smoke\"}"
expect 201 "sign up"
TOKEN=$(jqb .data.tokens.access_token)
REFRESH=$(jqb .data.tokens.refresh_token)

call GET /dashboard; [ "$STATUS" = 403 ] || fail "unverified users must not reach the dashboard (got $STATUS)"; pass "unverified user blocked"

CODE=""
for _ in $(seq 1 20); do # the log may be written a moment later (container log drivers buffer)
  CODE=$(grep -F "$EMAIL" "$API_LOG" 2>/dev/null | tail -1 | grep -oE '\b[0-9]{6}\b' | tail -1 || true)
  [ -n "$CODE" ] && break
  sleep 0.5
done
[ -n "$CODE" ] || fail "no verification code for $EMAIL in $API_LOG"
call POST /auth/verify-email "{\"code\":\"$CODE\"}"; expect 200 "verify email"

call POST /auth/refresh "{\"refresh_token\":\"$REFRESH\"}"; expect 200 "refresh rotates tokens"
TOKEN=$(jqb .data.access_token)
call POST /auth/refresh "{\"refresh_token\":\"$REFRESH\"}"; [ "$STATUS" = 401 ] || fail "reused refresh token accepted ($STATUS)"; pass "reused refresh token rejected"

call GET /assistant/status; expect 200 "assistant status (configured=$(jqb .data.configured))"
call GET "/foods?q=jollof"; expect 200 "food search"
FOOD=$(jqb '.data.items[0].id')
TZ_NAME=Africa/Lagos
TODAY=$(TZ=$TZ_NAME date +%Y-%m-%d)
ONBOARD=$(jq -n --arg food "$FOOD" --arg tz "$TZ_NAME" '{
  profile: { first_name: "Smoke", date_of_birth: "1995-05-20", gender: "female", country_code: "NG", height_cm: 165, weight_kg: 68,
    target_weight_kg: 62, unit_system: "metric", goal: "lose_weight", diet_type: "omnivore", diet_type_other: null,
    activity_level: "moderate", exercise_days_per_week: 3, wake_time: "06:30", sleep_time: "22:30", work_routine: "office_day",
    meal_frequency: 3,
    meal_slots: [ {slot:"breakfast",label:"Breakfast",time:"07:30",enabled:true}, {slot:"lunch",label:"Lunch",time:"13:00",enabled:true},
                  {slot:"dinner",label:"Dinner",time:"19:30",enabled:true} ],
    budget_amount: 5000, budget_period: "daily", currency: "NGN", timezone: $tz },
  preferences: { favourite_food_ids: [$food], disliked_food_ids: [], excluded_ingredients: [], allergies: ["peanut"], intolerances: [],
    preferred_cuisines: ["nigerian"] } }')
call POST /onboarding/complete "$ONBOARD"; expect 200 "complete onboarding (target $(jqb .data.targets.calories) kcal)"

call POST /meal-plans/generate "{\"period\":\"weekly\",\"start_date\":\"$TODAY\",\"use_ai\":false,\"confirmed\":true}"
expect 201 "generate weekly plan (engine)"
PLAN=$(jqb .data.id)
[ "$(jqb .data.status)" = draft ] || fail "new plan should be a draft"
MEALS=$(jqb '[.data.days[].meals[].id] | join(" ")')
call POST "/meal-plans/$PLAN/activate"; [ "$STATUS" = 409 ] || fail "unreviewed plan activated ($STATUS)"; pass "unreviewed plan cannot be activated"
for m in $MEALS; do call POST "/meal-plans/$PLAN/meals/$m/review" '{"decision":"accept"}'; [ "$STATUS" = 200 ] || fail "accept meal $m ($STATUS)"; done
pass "accept all $(wc -w <<<"$MEALS") meals"
call POST "/meal-plans/$PLAN/activate"; expect 200 "activate plan"

call GET "/dashboard?date=$TODAY"; expect 200 "dashboard"
MEAL=$(jqb '.data.meals[0].id')
CID=$(uuid)
call POST "/meals/$MEAL/complete" "{\"client_id\":\"$CID\",\"occurred_at\":\"$(now)\"}"; expect 200 "complete a meal"
call POST "/meals/$MEAL/complete" "{\"client_id\":\"$CID\",\"occurred_at\":\"$(now)\"}"; expect 200 "replayed meal action is idempotent"

CID=$(uuid)
call POST /hydration/entries "{\"client_id\":\"$CID\",\"amount_ml\":500,\"logged_at\":\"$(now)\"}"; expect 201 "log water"
call POST /hydration/entries "{\"client_id\":\"$CID\",\"amount_ml\":500,\"logged_at\":\"$(now)\"}"; expect 200 "replayed water log is idempotent"
call GET "/hydration/day?date=$TODAY"; expect 200 "water today: $(jqb .data.total_ml) of $(jqb .data.target_ml) ml"
call POST /progress/weights "{\"client_id\":\"$(uuid)\",\"weight_kg\":67.6,\"recorded_at\":\"$(now)\"}"; expect 201 "log weight"
call GET "/progress/summary?period=week"; expect 200 "progress summary (adherence $(jqb .data.adherence.completed)/$(jqb .data.adherence.planned), change $(jqb .data.weight.change_kg) kg)"
call GET /reminders/settings; expect 200 "reminder settings"
call PUT /reminders/settings "$(jqb '.data | .voice.enabled = true | del(.updated_at)')"; expect 200 "save reminder settings"

call GET /me/export; expect 200 "export my data ($(jqb '.data.hydration_entries | length') water, $(jqb '.data.weight_entries | length') weight entries)"

call DELETE /me "{\"password\":\"wrong-password\"}"; [ "$STATUS" = 401 ] || [ "$STATUS" = 403 ] || [ "$STATUS" = 422 ] || fail "delete with wrong password ($STATUS)"; pass "delete refused with wrong password"
call DELETE /me "{\"password\":\"$PASSWORD\"}"; expect 204 "delete account"
call GET /me; [ "$STATUS" = 401 ] || fail "deleted user's token still works ($STATUS)"; pass "deleted user's token rejected"

echo "All $STEP checks passed."
