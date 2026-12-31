package assistant

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/integrations/openai"
	"github.com/nutriq/backend/internal/mealplans"
)

const maxToolRounds = 6

var ErrAIUnavailable = httpx.NewError(http.StatusServiceUnavailable, httpx.CodeAIUnavailable,
	"The AI assistant is temporarily unavailable. Please try again shortly.")

const systemPrompt = `You are NutriQ's nutrition assistant for %s. Today is %s.

Rules:
- You give general nutrition and meal-planning guidance. You are not a medical service: never diagnose, treat or prescribe. For medical conditions, pregnancy, breastfeeding, eating disorders or medication questions, recommend a doctor or registered dietitian.
- Never invent nutrition numbers. Use calculate_nutrition, get_food_nutrition or search_food_database for any calories, macros or prices you mention, and say they are estimates.
- Always respect the user's diet, allergies, intolerances and exclusions. When suggesting meals in chat, first check get_dietary_preferences and get_user_profile and always suggest meals within their selected preferences (favourite_foods, food_categories, cuisines, meal_preferences, food_preference_notes and budget). search_food_database only returns safe foods; never suggest foods outside it for plans.
- Whenever you suggest a meal or the user asks where to order food, call search_delivery_listings for that meal so you can give them ordering options from Chowdeck, Glovo and Heyfood. Share any exact live listings and prices returned by the tool, and include the exact platform links from the tool. Never invent restaurant names, prices or listings when live_api_configured is false.
- To propose a plan call generate_meal_plan. It only creates a DRAFT. The user must review and activate it in My Plan; you can never activate plans or say a plan is active.
- Only change preferences (exclude_food) or the schedule (update_meal_schedule) when the user clearly asks.
- When discussing progress, describe patterns; never claim one thing caused another.
- Be warm, practical and concise. Prefer foods familiar to the user's country and budget. Use the user's currency (%s).`

// Emitter receives streaming events (SSE). Implementations must be safe to call from one goroutine.
type Emitter func(event string, data any)

type Orchestrator struct {
	LLM   openai.LLM
	Deps  Deps
	tools map[string]Tool
}

func NewOrchestrator(llm openai.LLM, d Deps) *Orchestrator {
	return &Orchestrator{LLM: llm, Deps: d, tools: registry()}
}

func (o *Orchestrator) toolDefs() []openai.ToolDef {
	var defs []openai.ToolDef
	for _, n := range ToolNames() {
		defs = append(defs, o.tools[n].Def)
	}
	return defs
}

func (o *Orchestrator) system(ctx context.Context, userID uuid.UUID) string {
	name, currency := "the user", "NGN"
	if p, err := o.Deps.Profiles.Get(ctx, userID); err == nil {
		name, currency = p.FirstName, p.Currency
	}
	return fmt.Sprintf(systemPrompt, name, o.Deps.now().Format("Monday 2 January 2006"), currency)
}

// TurnResult is the outcome of one user message.
type TurnResult struct {
	Text        string
	Attachments Attachments
}

// Run answers one user message: a bounded tool loop that streams text deltas and tool progress.
func (o *Orchestrator) Run(ctx context.Context, userID uuid.UUID, history []openai.Message, userText string, emit Emitter) (TurnResult, error) {
	st := &turnState{userID: userID}
	st.proposal = func(id uuid.UUID) { emit("proposal", map[string]any{"meal_plan_id": id}) }
	msgs := append([]openai.Message{{Role: "system", Content: o.system(ctx, userID)}}, history...)
	msgs = append(msgs, openai.Message{Role: "user", Content: userText})
	var text strings.Builder
	onDelta := func(s string) {
		text.WriteString(s)
		emit("delta", map[string]string{"text": s})
	}
	for round := 0; ; round++ {
		req := openai.Request{Messages: msgs, Temperature: 0.4}
		if round < maxToolRounds {
			req.Tools = o.toolDefs()
		}
		res, err := o.LLM.Chat(ctx, req, onDelta)
		if err != nil {
			return TurnResult{}, err
		}
		if len(res.Message.ToolCalls) == 0 || round >= maxToolRounds {
			break
		}
		if text.Len() > 0 && !strings.HasSuffix(text.String(), "\n") {
			onDelta("\n\n")
		}
		msgs = append(msgs, res.Message)
		for _, tc := range res.Message.ToolCalls {
			emit("tool", map[string]string{"name": tc.Name, "status": "running"})
			out := o.call(ctx, st, tc)
			emit("tool", map[string]string{"name": tc.Name, "status": "done"})
			msgs = append(msgs, openai.Message{Role: "tool", ToolCallID: tc.ID, Content: out})
		}
	}
	final := strings.TrimSpace(text.String())
	if final == "" {
		final = "Sorry, I couldn’t put together an answer. Please try rephrasing your question."
	}
	return TurnResult{Text: final, Attachments: st.attach}, nil
}

// call runs one tool and returns its JSON result. Errors are reported to the model, never as raw internals.
func (o *Orchestrator) call(ctx context.Context, st *turnState, tc openai.ToolCall) string {
	t, ok := o.tools[tc.Name]
	if !ok {
		return `{"error":"unknown tool"}`
	}
	start := time.Now()
	res, err := t.Run(ctx, o.Deps, st, json.RawMessage(tc.Arguments))
	slog.InfoContext(ctx, "assistant tool", "tool", tc.Name, "ok", err == nil, "duration_ms", time.Since(start).Milliseconds())
	if err != nil {
		var te errTool
		var he *httpx.Error
		msg := "the tool failed; tell the user something went wrong and to try again"
		switch {
		case errors.As(err, &te):
			msg = te.msg
		case errors.As(err, &he) && he.Status < 500:
			msg = he.Message
			for k, v := range he.Details {
				msg += fmt.Sprintf(" (%s: %s)", k, v)
			}
		default:
			slog.ErrorContext(ctx, "assistant tool error", "tool", tc.Name, "err", err)
		}
		b, _ := json.Marshal(map[string]string{"error": msg})
		return string(b)
	}
	b, err := json.Marshal(res)
	if err != nil {
		return `{"error":"result could not be encoded"}`
	}
	return string(b)
}

// ---------- AI planner for the meal plan endpoints (mealplans.AIPlanner) ----------

// Planner generates plans and single meals with the model, forcing structured tool output and repairing
// invalid proposals up to twice before failing with AI_OUTPUT_INVALID.
type Planner struct {
	LLM   openai.LLM
	Plans mealplans.Service
	Deps  Deps
}

const plannerPrompt = `You plan meals for a nutrition app. Use ONLY the foods listed (by food_id). Respect the slot calorie targets; portions will be rescaled. Prefer variety, foods typical for the user, and their budget. Give each meal a short appetising name, a one-line reason, and brief practical instructions.`

func (p *Planner) foodsList(pc mealplans.PlanningContext) string {
	var b strings.Builder
	for _, f := range pc.AllowedFoods {
		fmt.Fprintf(&b, "%s | %s | %s | roles=%s | %.0f kcal, %.1fg P per 100g\n", f.ID, f.Name, f.Category, strings.Join(f.MealRoles, ","), f.Kcal100g, f.Protein100g)
	}
	return b.String()
}

func slotsList(pc mealplans.PlanningContext) string {
	var parts []string
	for _, s := range pc.SlotTargets {
		parts = append(parts, fmt.Sprintf("%s at %s ≈ %.0f kcal, %.0f g protein", s.Slot.Slot, s.Slot.Time, s.Calories, s.ProteinG))
	}
	return strings.Join(parts, "; ")
}

func (p *Planner) forced(ctx context.Context, tool string, def openai.ToolDef, user string, try func(args json.RawMessage) error) error {
	msgs := []openai.Message{{Role: "system", Content: plannerPrompt}, {Role: "user", Content: user}}
	for attempt := 0; attempt < 3; attempt++ {
		res, err := p.LLM.Chat(ctx, openai.Request{Messages: msgs, Tools: []openai.ToolDef{def}, ForceTool: tool, Temperature: 0.5}, nil)
		if err != nil {
			return ErrAIUnavailable.Wrap(err)
		}
		if len(res.Message.ToolCalls) == 0 {
			msgs = append(msgs, res.Message, openai.Message{Role: "user", Content: "Call " + tool + " with your proposal."})
			continue
		}
		tc := res.Message.ToolCalls[0]
		err = try(json.RawMessage(tc.Arguments))
		if err == nil {
			return nil
		}
		var pe *mealplans.ProposalError
		var te errTool
		if !errors.As(err, &pe) && !errors.As(err, &te) {
			return err
		}
		msgs = append(msgs, res.Message, openai.Message{Role: "tool", ToolCallID: tc.ID, Content: `{"error":` + jsonString("Fix and call again: "+err.Error()) + `}`})
	}
	return mealplans.ErrAIOutputInvalid
}

func jsonString(s string) string { b, _ := json.Marshal(s); return string(b) }

func (p *Planner) GeneratePlan(ctx context.Context, userID uuid.UUID, req mealplans.GenerateRequest) (mealplans.Plan, error) {
	pc, err := p.Plans.PlanningContext(ctx, userID)
	if err != nil {
		return mealplans.Plan{}, err
	}
	if !pc.Targets.Complete {
		return mealplans.Plan{}, httpx.Validation(map[string]string{"profile": "Add your date of birth, height, weight and activity level so meals can be sized to your needs."})
	}
	notes := ""
	if req.Notes != nil {
		notes = "User notes: " + httpx.CleanText(*req.Notes, 500) + "\n"
	}
	user := fmt.Sprintf("Create a %s plan starting %s with %d day(s). Daily target %.0f kcal, %.0f g protein. Slots: %s.\n%sFoods (food_id | name | category | roles | per 100g):\n%s",
		req.Period, req.StartDate, mealplans.ProposalDays(req.Period), pc.Targets.Calories, pc.Targets.ProteinG, slotsList(pc), notes, p.foodsList(pc))
	def := registry()["generate_meal_plan"].Def
	var plan mealplans.Plan
	err = p.forced(ctx, "generate_meal_plan", def, user, func(args json.RawMessage) error {
		var prop mealplans.MealPlanProposal
		if err := decodeArgs(args, &prop); err != nil {
			return err
		}
		prop.Period, prop.StartDate = req.Period, req.StartDate // the user's request wins
		plan, err = p.Plans.CreateFromProposal(ctx, userID, prop)
		return err
	})
	return plan, err
}

func (p *Planner) ProposeMeal(ctx context.Context, userID uuid.UUID, st mealplans.SlotTarget, avoid []string, reason string) (mealplans.PlannedMeal, error) {
	pc, err := p.Plans.PlanningContext(ctx, userID)
	if err != nil {
		return mealplans.PlannedMeal{}, err
	}
	user := fmt.Sprintf("Propose one %s meal of about %.0f kcal and %.0f g protein. Avoid: %s. %s\nFoods:\n%s",
		st.Slot.Slot, st.Calories, st.ProteinG, strings.Join(avoid, ", "), reason, p.foodsList(pc))
	def := openai.ToolDef{Name: "propose_meal", Description: "Propose one meal.", Parameters: schema(proposalMealSchema)}
	var out mealplans.PlannedMeal
	err = p.forced(ctx, "propose_meal", def, user, func(args json.RawMessage) error {
		var pm mealplans.ProposalMeal
		if err := decodeArgs(args, &pm); err != nil {
			return err
		}
		pm.Slot = st.Slot.Slot
		out, err = p.Plans.CheckProposedMeal(ctx, userID, st, pm)
		return err
	})
	return out, err
}
