# ADR-003: AI orchestration & tool calling

**Status:** Accepted

## Context
The assistant must understand goals, extract preferences, propose meals and modify plans, but it must never write
to the database directly, never leak keys to the client, and its output must be machine-validated.

## Decision
- All AI calls happen in the backend (`internal/assistant` orchestrator + `internal/integrations/openai` client).
  The OpenAI key (`OPENAI_API_KEY`) exists only in backend env. Model via `OPENAI_MODEL`.
- The `openai` package exposes an `LLM` interface (`Chat(ctx, req) (stream, error)`) so the orchestrator is unit-testable
  with a scripted fake. **There is no silent mock in production paths:** if `OPENAI_API_KEY` is empty the assistant
  reports `configured:false` and endpoints return `503 AI_NOT_CONFIGURED`.
- The orchestrator runs a bounded tool loop (max 6 tool rounds per message) using OpenAI function calling.
  Tools are registered in a `ToolRegistry`; each tool has a JSON Schema for its arguments, validated before execution,
  and executes through domain services with the conversation owner's `user_id`:

| Tool | Kind | Backed by |
|---|---|---|
| `get_user_profile` | read | profiles.Service |
| `get_dietary_preferences` | read | preferences.Service |
| `search_food_database` | read | foods.Service (filters by restrictions) |
| `get_food_nutrition` | read | foods.Service |
| `calculate_nutrition` | read | nutrition.Calculator |
| `validate_meal_plan` | read | nutrition.Validator |
| `exclude_food` | mutate (preferences) | preferences.Service.AddExclusion |
| `generate_meal_plan` | mutate (creates **draft** only) | mealplans.Service.GenerateFromProposal |
| `replace_meal` | mutate (draft plan, or returns proposal for active) | mealplans.Service.ReplaceMeal |
| `update_meal_schedule` | mutate | schedule service |

- **Structured output:** when the model proposes meals, it must call `generate_meal_plan` with a `MealPlanProposal`
  (strict JSON Schema: days → meals → `{slot, name, description, items:[{food_id, grams}], instructions, prep_minutes, reason}`).
  Only catalogue `food_id`s are allowed; the backend recomputes all macros from the catalogue (the model never supplies
  nutrition numbers), the engine rescales portions toward targets, and the validator checks restrictions/targets.
  Invalid proposals are returned to the model as tool errors (up to 2 repair attempts) and otherwise surfaced as
  `AI_OUTPUT_INVALID`.
- **Confirmation workflow:** AI-created plans are always `draft` with each meal `review_status=pending`. The user accepts,
  rejects or replaces meals in the app; `/activate` requires all accepted + valid. The AI cannot call activate.
- System prompt includes safety rules: not a medical service, no diagnosis, encourage professional advice for medical
  conditions/pregnancy/eating disorders, never claim causation from progress data.
- Conversation history (last 20 messages) plus a compact profile snapshot are sent; PII beyond first name is not sent.
- Responses are streamed to the client over SSE; the final message is persisted.
