#!/usr/bin/env bash
# End-to-end smoke test against a running NutriQ API (development config with the DEV MAILER).
#
#   API_URL=http://localhost:8080/api/v1 API_LOG=/path/to/api.log ./infrastructure/scripts/smoke.sh
#
# API_LOG must be the API's log output: the DEV MAILER prints verification codes and reset links there. The
# script creates a throwaway user, walks the main journey (register, verify, sessions, the nine onboarding steps,
# profile sections, password reset, plan, meals, water, weight, progress, reminders, export) and deletes the account
# at the end. Needs curl and jq.
#
# Public auth routes allow 10 requests per IP per minute and one run uses 9, so wait a minute between runs.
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

call GET /auth/config; expect 200 "auth config (min password $(jqb .data.password_policy.min_length), google=$(jqb .data.google_enabled))"
call POST /auth/register "{\"full_name\":\"Smoke Test\",\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"confirm_password\":\"$PASSWORD\",\"accept_terms\":false}"
[ "$STATUS" = 422 ] || fail "registration without accepting terms ($STATUS)"; pass "terms acceptance required"
call POST /auth/register "{\"full_name\":\"Smoke Test\",\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"confirm_password\":\"$PASSWORD\",\"accept_terms\":true}"
expect 201 "register"
TOKEN=$(jqb .data.tokens.access_token)
REFRESH=$(jqb .data.tokens.refresh_token)

call GET /dashboard; [ "$STATUS" = 403 ] || fail "unverified users must not reach the dashboard (got $STATUS)"; pass "unverified user blocked"

# mail_line PATTERN: newest DEV MAILER log line for this user that matches PATTERN (the log may lag a moment).
mail_line() {
  local line=""
  for _ in $(seq 1 20); do
    line=$(grep -F "$EMAIL" "$API_LOG" 2>/dev/null | grep -E "$1" | tail -1 || true)
    [ -n "$line" ] && break
    sleep 0.5
  done
  printf '%s' "$line"
}
CODE=$(mail_line '\b[0-9]{6}\b' | grep -oE '\b[0-9]{6}\b' | tail -1 || true)
[ -n "$CODE" ] || fail "no verification code for $EMAIL in $API_LOG"
call POST /auth/verify-email "{\"code\":\"$CODE\"}"; expect 200 "verify email"

call POST /auth/refresh "{\"refresh_token\":\"$REFRESH\"}"; expect 200 "refresh rotates tokens"
TOKEN=$(jqb .data.access_token)
call POST /auth/refresh "{\"refresh_token\":\"$REFRESH\"}"; [ "$STATUS" = 401 ] || fail "reused refresh token accepted ($STATUS)"; pass "reused refresh token rejected"
# Reuse detection revokes the whole session family, so sign in again.
call POST /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"; expect 200 "sign in"
TOKEN=$(jqb .data.tokens.access_token)

call GET /assistant/status; expect 200 "assistant status (configured=$(jqb .data.configured))"
call GET "/foods?q=jollof"; expect 200 "food search"
FOOD=$(jqb '.data.items[0].id')

# Food catalogue and nutrition engine (Phase 3)
call GET /foods/categories; expect 200 "food categories ($(jqb '.data | length'))"
call GET "/foods/search?q=moin%20moin"; expect 200 "search a Nigerian spelling (moin moin → $(jqb '.data.items[0].slug'))"
[ "$(jqb '.data.items[0].slug')" = moi-moi ] || fail "moin moin did not find moi moi"
call GET /foods/search/recent; expect 200 "recent searches ($(jqb '.data[0].query'))"
call GET "/foods?category=rice_grains&sort=protein_desc&limit=5"; expect 200 "filter and sort ($(jqb '.data.total') rice and grains)"
call GET "/foods/search?q=white%20rice"; RICE=$(jqb '[.data.items[] | select(.slug == "white-rice-boiled")][0].id')
[ -n "$RICE" ] && [ "$RICE" != null ] || fail "white rice not found"
call GET "/foods/$RICE"; expect 200 "food detail ($(jqb '.data.nutrients | length') nutrients, $(jqb '.data.verification.status'), source $(jqb '.data.sources[0].slug'))"
call GET "/foods/$RICE/servings"; expect 200 "servings and units ($(jqb '[.data.conversions[].unit] | join(",")'))"
call POST /nutrition/calculate "{\"items\":[{\"food_id\":\"$RICE\",\"quantity\":250,\"unit\":\"g\"}]}"
expect 200 "calculate 250 g rice ($(jqb '.data.totals[] | select(.code == "energy_kcal") | .amount') kcal)"
call POST /nutrition/calculate "{\"items\":[{\"food_id\":\"$RICE\",\"quantity\":1,\"unit\":\"piece\"}]}"
expect 422 "no universal weight for a piece of rice"
call POST /nutrition/calculate-recipe "{\"items\":[{\"food_id\":\"$RICE\",\"quantity\":500,\"unit\":\"g\"}],\"servings\":4,\"yield_factor\":0.9,\"scale_to_servings\":2}"
expect 200 "recipe per serving ($(jqb '.data.per_serving[] | select(.code == "energy_kcal") | .amount') kcal, per 100 g basis $(jqb .data.per_100g_basis), $(jqb .data.finished_weight_g) g finished, scaled x$(jqb .data.scaled.factor))"
call GET /foods/categories/fish_seafood; expect 200 "category tree ($(jqb '[.data.subcategories[].slug] | join(",")'))"
call GET "/foods/search?q=efo-riro"; expect 200 "hyphenated search (efo-riro → $(jqb '.data.items[0].slug'))"
call GET "/foods?min_protein=15&sort=newest&limit=3"; expect 200 "nutrition filter and newest sort ($(jqb '.data.total') foods)"
call GET /admin/foods; expect 403 "catalogue admin needs a role"
TZ_NAME=Africa/Lagos
TODAY=$(TZ=$TZ_NAME date +%Y-%m-%d)

call GET /onboarding; expect 200 "onboarding starts at step $(jqb .data.current_step)"
step() { call PUT "/onboarding/step/$1" "$2"; expect 200 "onboarding step $1 ($3)"; }
step 1 '{"full_name":"Smoke Test","date_of_birth":"1995-05-20","biological_sex":"female","country_code":"NG","region":"LA","language":"en-NG","weight_unit":"kg","height_unit":"cm"}' "personal"
step 2 '{"height_cm":165,"weight_kg":68,"target_weight_kg":62}' "measurements"
step 3 '{"goal":"lose_weight","secondary_goals":["more_protein","hydration"],"goal_description":"More energy"}' "goals"
step 4 '{"activity_level":"moderate","exercise_days_per_week":3,"work_routine":"office_day"}' "activity"
step 5 '{"food_categories":["nigerian","grains_cereals"],"food_preference_notes":"Love jollof"}' "food preferences"
call POST /onboarding/complete; [ "$STATUS" = 422 ] || fail "onboarding completed without an allergy answer ($STATUS)"; pass "allergy answer required before completing"
step 6 '{"dietary_restrictions":[{"restriction":"halal","details":null}],"allergy_status":"has_allergies","allergies":[{"allergen":"peanut","custom_name":null,"severity":"severe","notes":null}]}' "restrictions and allergies"
step 7 "$(jq -nc --arg tz "$TZ_NAME" '{meal_frequency:3, meal_slots:[{slot:"breakfast",label:"Breakfast",time:"07:30",enabled:true},{slot:"lunch",label:"Lunch",time:"13:00",enabled:true},{slot:"dinner",label:"Dinner",time:"19:30",enabled:true}], meal_preferences:{breakfast:"light",snacks:"one"}, wake_time:"06:30", sleep_time:"22:30", timezone:$tz}')" "meal routine"
step 8 '{"budget_period":"daily","budget_min_amount":3000,"budget_amount":5000,"currency":"NGN"}' "budget"
[ "$(jqb '.data.completed_steps | length')" = 8 ] || fail "expected 8 completed steps"
call POST /onboarding/complete; expect 200 "complete onboarding (target $(jqb .data.targets.calories) kcal)"
[ "$(jqb .data.user.onboarding_completed)" = true ] || fail "user not marked onboarded"

call GET /profile; expect 200 "profile ($(jqb '.data.allergies | length') allergy, $(jqb '.data.dietary_restrictions | length') restriction)"
call PATCH /profile/goals '{"goal_description":"Steady energy at work"}'; expect 200 "edit goals section"
call PUT /preferences "{\"favourite_food_ids\":[\"$FOOD\"],\"disliked_food_ids\":[],\"excluded_ingredients\":[],\"intolerances\":[]}"; expect 200 "favourite foods"
call POST "/users/me/favourites/foods/$RICE"; expect 200 "add a favourite food"
call GET /users/me/favourites/foods; expect 200 "favourites ($(jqb '.data.total') foods)"
[ "$(jqb '.data.total')" = 2 ] || fail "expected 2 favourites"
call DELETE "/users/me/favourites/foods/$RICE"; expect 204 "remove a favourite food"
call GET "/foods/$RICE/eligibility"; expect 200 "white rice for this user: $(jqb .data.status)"
# Severe allergy + allergen data derived from a typical recipe → the user is asked to check, never told it is safe.
[ "$(jqb .data.status)" = requires_review ] && [ "$(jqb '.data.reasons[0].code')" = SEVERE_ALLERGY_REVIEW ] || fail "rice should need a check for a severe allergy"
call GET "/foods/search?q=suya"; SUYA=$(jqb '[.data.items[] | select(.slug == "beef-suya")][0].id')
call GET "/foods/$SUYA/eligibility"; expect 200 "suya with a severe peanut allergy: $(jqb .data.status) ($(jqb '[.data.reasons[].code] | join(",")'))"
[ "$(jqb .data.status)" = excluded ] || fail "suya should be excluded for a peanut allergy"
call POST /foods/eligibility "{\"food_ids\":[\"$RICE\",\"$SUYA\"]}"; expect 200 "batch eligibility ($(jqb '[.data.items[].status] | join(",")'))"
call GET "/foods?q=suya&for_me=true"; expect 200 "personalised search ($(jqb '.data.items[0].eligibility.status'))"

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

call PATCH /profile/allergies '{"allergy_status":"has_allergies","allergies":[{"allergen":"peanut","custom_name":null,"severity":"severe","notes":null},{"allergen":"shellfish","custom_name":null,"severity":"mild","notes":null}]}'
expect 200 "add an allergy (plans flagged: $(jqb '.data.plans_flagged | length'))"
[ "$(jqb '.data.plans_flagged | length')" -ge 1 ] || fail "allergy change did not flag the active plan"
call POST "/meal-plans/$PLAN/revalidate"; expect 200 "revalidate plan against the new allergy (status $(jqb .data.status))"

call GET /me/export; expect 200 "export my data ($(jqb '.data.hydration_entries | length') water, $(jqb '.data.body_measurements | length') measurements, $(jqb '.data.consents | length') consents)"

# Password reset: the emailed link carries a single-use token; using it signs out every session.
call POST /auth/forgot-password "{\"email\":\"$EMAIL\"}"; expect 202 "request password reset"
RESET=$(mail_line 'token=' | grep -oE 'token=[A-Za-z0-9_%-]+' | tail -1 | cut -d= -f2 || true)
[ -n "$RESET" ] || fail "no reset link for $EMAIL in $API_LOG"
NEW_PASSWORD="smoke-$(openssl rand -hex 8)"
call POST /auth/reset-password "{\"token\":\"$RESET\",\"new_password\":\"$NEW_PASSWORD\",\"confirm_password\":\"$NEW_PASSWORD\"}"; expect 204 "reset password"
call POST /auth/reset-password "{\"token\":\"$RESET\",\"new_password\":\"$NEW_PASSWORD\",\"confirm_password\":\"$NEW_PASSWORD\"}"
[ "$STATUS" = 400 ] || [ "$STATUS" = 422 ] || fail "reset token reused ($STATUS)"; pass "reset token is single-use"
call POST /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"; [ "$STATUS" = 401 ] || fail "old password still works ($STATUS)"; pass "old password rejected"
PASSWORD=$NEW_PASSWORD
call POST /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"; expect 200 "sign in with new password"
TOKEN=$(jqb .data.tokens.access_token)
REFRESH=$(jqb .data.tokens.refresh_token)
call POST /auth/logout-all; expect 204 "sign out of all devices"
call POST /auth/refresh "{\"refresh_token\":\"$REFRESH\"}"; [ "$STATUS" = 401 ] || fail "refresh after logout-all ($STATUS)"; pass "sessions revoked everywhere"
call POST /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"; expect 200 "sign in again"
TOKEN=$(jqb .data.tokens.access_token)

call DELETE /me "{\"password\":\"wrong-password\"}"; [ "$STATUS" = 401 ] || [ "$STATUS" = 403 ] || [ "$STATUS" = 422 ] || fail "delete with wrong password ($STATUS)"; pass "delete refused with wrong password"
call DELETE /me "{\"password\":\"$PASSWORD\"}"; expect 204 "delete account"
call GET /me; [ "$STATUS" = 401 ] || fail "deleted user's token still works ($STATUS)"; pass "deleted user's token rejected"

echo "All $STEP checks passed."
