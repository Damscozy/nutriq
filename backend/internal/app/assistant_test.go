package app_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/integrations/openai"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/platform/ratelimit"
	"github.com/nutriq/backend/internal/testutil"
)

// scriptLLM is a scripted model: each call is answered by the next step, which sees the full request.
type scriptLLM struct {
	mu    sync.Mutex
	steps []func(req openai.Request) (openai.Response, error)
	calls []openai.Request
}

func (s *scriptLLM) Chat(_ context.Context, req openai.Request, onDelta func(string)) (openai.Response, error) {
	s.mu.Lock()
	s.calls = append(s.calls, req)
	if len(s.steps) == 0 {
		s.mu.Unlock()
		return openai.Response{}, errors.New("script exhausted")
	}
	step := s.steps[0]
	s.steps = s.steps[1:]
	s.mu.Unlock()
	res, err := step(req)
	if err == nil && res.Message.Content != "" && onDelta != nil {
		for _, w := range strings.SplitAfter(res.Message.Content, " ") {
			onDelta(w)
		}
	}
	return res, err
}

func (s *scriptLLM) push(steps ...func(openai.Request) (openai.Response, error)) {
	s.mu.Lock()
	s.steps = append(s.steps, steps...)
	s.mu.Unlock()
}

func say(text string) func(openai.Request) (openai.Response, error) {
	return func(openai.Request) (openai.Response, error) {
		return openai.Response{Message: openai.Message{Role: "assistant", Content: text}, FinishReason: "stop"}, nil
	}
}

func call(name string, args func(req openai.Request) any) func(openai.Request) (openai.Response, error) {
	return func(req openai.Request) (openai.Response, error) {
		b, _ := json.Marshal(args(req))
		return openai.Response{Message: openai.Message{Role: "assistant", ToolCalls: []openai.ToolCall{{ID: "call_" + uuid.NewString()[:8], Name: name, Arguments: string(b)}}}}, nil
	}
}

func lastTool(req openai.Request) map[string]any {
	m := req.Messages[len(req.Messages)-1]
	var out map[string]any
	_ = json.Unmarshal([]byte(m.Content), &out)
	return out
}

func newAIHarness(t *testing.T, llm openai.LLM) *harness {
	pool := testutil.DB(t)
	rec := &mailer.Recorder{}
	cfg := config.Config{Env: "test", JWTSecret: []byte(strings.Repeat("k", 32)), AccessTokenTTL: 15 * time.Minute,
		RefreshTokenTTL: 24 * time.Hour, BcryptCost: 4, MailDriver: "log", OpenAIModel: "test-model"}
	a := app.New(app.Deps{Config: cfg, Pool: pool, Limiter: ratelimit.NewMemory(), Mailer: rec, LLM: llm})
	h := &harness{t: t, mail: rec, app: a, pool: pool}
	h.srv = newServer(t, a)
	h.execFn = func(sql string, args ...any) {
		if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
			t.Fatalf("exec: %v", err)
		}
	}
	return h
}

type sseEvent struct {
	Event string
	Data  map[string]any
}

func (h *harness) stream(path, token string, body any) []sseEvent {
	h.t.Helper()
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest("POST", h.srv.URL+path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream")
	req.Header.Set("Authorization", "Bearer "+token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		h.t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 || !strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
		h.t.Fatalf("stream status %d %s", res.StatusCode, res.Header.Get("Content-Type"))
	}
	var out []sseEvent
	sc := bufio.NewScanner(res.Body)
	var cur sseEvent
	for sc.Scan() {
		line := sc.Text()
		switch {
		case strings.HasPrefix(line, "event: "):
			cur.Event = strings.TrimPrefix(line, "event: ")
		case strings.HasPrefix(line, "data: "):
			_ = json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &cur.Data)
		case line == "" && cur.Event != "":
			out = append(out, cur)
			cur = sseEvent{}
		}
	}
	return out
}

func events(evs []sseEvent) []string {
	var names []string
	for _, e := range evs {
		if e.Event != "delta" || len(names) == 0 || names[len(names)-1] != "delta" {
			names = append(names, e.Event)
		}
	}
	return names
}

func TestAssistantNotConfigured(t *testing.T) {
	h := newHarness(t)
	s := onboarded(t, h, "noai@example.com")
	if r := h.do("GET", "/api/v1/assistant/status", s.access, nil); r.data()["configured"] != false {
		t.Fatalf("status: %v", r.Body)
	}
	if r := h.do("GET", "/api/v1/assistant/suggestions", s.access, nil); r.Status != 200 || len(list(r.Body["data"])) < 3 {
		t.Fatalf("suggestions: %v", r.Body)
	}
	c := h.do("POST", "/api/v1/assistant/conversations", s.access, map[string]any{})
	if c.Status != 201 {
		t.Fatalf("create: %v", c.Body)
	}
	cid := c.data()["id"].(string)
	r := h.do("POST", "/api/v1/assistant/conversations/"+cid+"/messages", s.access, map[string]any{"client_id": uuid.NewString(), "content": "hi"})
	if r.Status != 503 || r.errCode() != "AI_NOT_CONFIGURED" {
		t.Fatalf("send: %d %v", r.Status, r.Body)
	}
	if m := h.do("GET", "/api/v1/assistant/conversations/"+cid+"/messages", s.access, nil); len(list(m.Body["data"])) != 0 {
		t.Fatal("nothing must be persisted when AI is not configured")
	}
}

func TestAssistantChatToolsAndPlanProposal(t *testing.T) {
	llm := &scriptLLM{}
	h := newAIHarness(t, llm)
	s := onboarded(t, h, "chat@example.com")
	other := onboarded(t, h, "chat-other@example.com")
	h.grantTier(s.userID, "premium", 24*time.Hour) // AI-built plans need advanced_meal_plans
	today := lagosToday().Format(time.DateOnly)
	if r := h.do("GET", "/api/v1/assistant/status", s.access, nil); r.data()["configured"] != true || r.data()["model"] != "test-model" {
		t.Fatalf("status: %v", r.Body)
	}
	cid := h.do("POST", "/api/v1/assistant/conversations", s.access, map[string]any{}).data()["id"].(string)
	msgPath := "/api/v1/assistant/conversations/" + cid + "/messages"

	// 1. A read tool, then a streamed answer.
	var searchResult map[string]any
	llm.push(
		call("search_food_database", func(openai.Request) any { return map[string]any{"query": "bean"} }),
		func(req openai.Request) (openai.Response, error) {
			searchResult = lastTool(req)
			return say("Here are some ideas.")(req)
		},
	)
	evs := h.stream(msgPath, s.access, map[string]any{"client_id": uuid.NewString(), "content": "What can I eat with beans?"})
	if got := events(evs); !slices.Equal(got, []string{"user_message", "tool", "tool", "delta", "done"}) {
		t.Fatalf("events: %v", got)
	}
	// Whole-word matching: "beans" excludes bean dishes but not soybean oil.
	for _, f := range list(searchResult["foods"]) {
		for _, w := range strings.FieldsFunc(strings.ToLower(f.(map[string]any)["name"].(string)), func(r rune) bool { return r < 'a' || r > 'z' }) {
			if w == "bean" || w == "beans" {
				t.Fatalf("excluded ingredient (beans) leaked into search: %v", f)
			}
		}
	}
	sys := llm.calls[0].Messages[0]
	if sys.Role != "system" || !strings.Contains(sys.Content, "Tunde") || strings.Contains(sys.Content, "chat@example.com") || len(llm.calls[0].Tools) != 10 {
		t.Fatalf("system prompt/tools: %q %d", sys.Content, len(llm.calls[0].Tools))
	}
	done := evs[len(evs)-1].Data
	if done["content"] != "Here are some ideas." || done["role"] != "assistant" || done["status"] != "complete" {
		t.Fatalf("done: %v", done)
	}

	// 2. generate_meal_plan: first an invalid proposal (unknown food) is repaired, then a draft is created.
	var foods []map[string]any
	pick := func(role string, n int) string {
		var c []string
		for _, f := range foods {
			if slices.Contains(list(f["meal_roles"]), any(role)) && f["category"] != "swallows" {
				c = append(c, f["food_id"].(string))
			}
		}
		return c[n%len(c)]
	}
	proposal := func(bad bool) any {
		var days []any
		for d := 0; d < 7; d++ {
			food := pick("base", d)
			if bad && d == 0 {
				food = uuid.NewString()
			}
			days = append(days, map[string]any{"meals": []any{
				map[string]any{"slot": "breakfast", "name": "Breakfast", "items": []any{map[string]any{"food_id": pick("breakfast", d), "grams": 200}, map[string]any{"food_id": pick("protein", d+1), "grams": 100}}, "reason": "Balanced start", "instructions": []string{"Cook and serve."}, "prep_minutes": 15},
				map[string]any{"slot": "lunch", "name": "Lunch", "items": []any{map[string]any{"food_id": food, "grams": 300}, map[string]any{"food_id": pick("protein", d), "grams": 150}}, "reason": "Filling"},
				map[string]any{"slot": "dinner", "name": "Dinner", "items": []any{map[string]any{"food_id": pick("base", d+3), "grams": 250}, map[string]any{"food_id": pick("protein", d+2), "grams": 150}}, "reason": "Light"},
			}})
		}
		return map[string]any{"period": "weekly", "start_date": today, "days": days}
	}
	var repairMsg string
	llm.push(
		call("search_food_database", func(openai.Request) any { return map[string]any{"limit": 40} }),
		call("generate_meal_plan", func(req openai.Request) any {
			for _, f := range list(lastTool(req)["foods"]) {
				foods = append(foods, obj(f))
			}
			return proposal(true)
		}),
		call("generate_meal_plan", func(req openai.Request) any {
			repairMsg, _ = lastTool(req)["error"].(string)
			return proposal(false)
		}),
		say("Your draft plan is ready to review in My Plan."),
	)
	evs = h.stream(msgPath, s.access, map[string]any{"client_id": uuid.NewString(), "content": "Make me a weekly plan"})
	if !strings.Contains(repairMsg, "not in the catalogue") {
		t.Fatalf("repair message: %q", repairMsg)
	}
	var planID string
	for _, e := range evs {
		if e.Event == "proposal" {
			planID, _ = e.Data["meal_plan_id"].(string)
		}
		if e.Event == "error" {
			t.Fatalf("error event: %v", e.Data)
		}
	}
	if planID == "" {
		t.Fatalf("no proposal event: %v", events(evs))
	}
	att := obj(evs[len(evs)-1].Data["attachments"])
	if att["meal_plan_id"] != planID {
		t.Fatalf("attachments: %v", att)
	}
	plan := h.do("GET", "/api/v1/meal-plans/"+planID, s.access, nil).data()
	if plan["status"] != "draft" || plan["source"] != "ai" {
		t.Fatalf("AI plan must be a draft labelled ai: %v %v", plan["status"], plan["source"])
	}
	meals := allMeals(plan)
	if len(meals) != 21 || meals[0]["review_status"] != "pending" || len(list(meals[0]["instructions"])) != 1 {
		t.Fatalf("ai meals: %d %v", len(meals), meals[0])
	}
	if v := obj(plan["validation"]); v["valid"] != true {
		t.Fatalf("validation: %v", v)
	}
	if h.do("GET", "/api/v1/meal-plans/"+planID, other.access, nil).Status != 404 {
		t.Fatal("cross-user plan access")
	}

	// 3. A provider failure is stored as an error reply; retrying with the same client_id regenerates, then replays.
	clientID := uuid.NewString()
	llm.push(func(openai.Request) (openai.Response, error) { return openai.Response{}, openai.ErrUnavailable })
	evs = h.stream(msgPath, s.access, map[string]any{"client_id": clientID, "content": "Snack ideas?"})
	if last := evs[len(evs)-1]; last.Event != "error" || last.Data["code"] != "AI_UNAVAILABLE" {
		t.Fatalf("expected error event: %v", events(evs))
	}
	llm.push(say("Try fruit or groundnuts."))
	r := h.do("POST", msgPath, s.access, map[string]any{"client_id": clientID, "content": "Snack ideas?"})
	if r.Status != 201 || obj(r.data()["assistant_message"])["content"] != "Try fruit or groundnuts." {
		t.Fatalf("retry: %d %v", r.Status, r.Body)
	}
	calls := len(llm.calls)
	r2 := h.do("POST", msgPath, s.access, map[string]any{"client_id": clientID, "content": "Snack ideas?"})
	if obj(r2.data()["assistant_message"])["id"] != obj(r.data()["assistant_message"])["id"] || len(llm.calls) != calls {
		t.Fatal("replay must return the stored reply without calling the model")
	}

	// History, listing and ownership.
	m := h.do("GET", msgPath, s.access, nil)
	msgs := list(m.Body["data"])
	if len(msgs) != 6 || obj(msgs[0])["role"] != "user" {
		t.Fatalf("messages: %d", len(msgs))
	}
	conv := obj(list(h.do("GET", "/api/v1/assistant/conversations", s.access, nil).Body["data"])[0])
	if conv["title"] != "What can I eat with beans?" || conv["last_message_preview"] == nil {
		t.Fatalf("conversation: %v", conv)
	}
	if h.do("GET", msgPath, other.access, nil).Status != 404 || h.do("DELETE", "/api/v1/assistant/conversations/"+cid, other.access, nil).Status != 404 {
		t.Fatal("cross-user conversation access")
	}
	if h.do("POST", msgPath, s.access, map[string]any{"client_id": uuid.NewString(), "content": strings.Repeat("a", 2001)}).Status != 422 {
		t.Fatal("content length")
	}
	if h.do("DELETE", "/api/v1/assistant/conversations/"+cid, s.access, nil).Status != 204 {
		t.Fatal("delete")
	}

	// 4. REST generation with use_ai goes through the AI planner (forced structured output).
	llm.push(call("generate_meal_plan", func(req openai.Request) any {
		if req.ForceTool != "generate_meal_plan" || !strings.Contains(req.Messages[1].Content, "Foods (food_id") {
			t.Errorf("planner request: %q", req.ForceTool)
		}
		return proposal(false)
	}))
	r = h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "weekly", "start_date": today, "confirmed": true})
	if r.Status != 201 || r.data()["source"] != "ai" {
		t.Fatalf("ai generate: %d %v", r.Status, r.Body)
	}
	// Three invalid attempts end in AI_OUTPUT_INVALID, and nothing is stored.
	before := len(list(h.do("GET", "/api/v1/meal-plans", s.access, nil).Body["data"]))
	for i := 0; i < 3; i++ {
		llm.push(call("generate_meal_plan", func(openai.Request) any { return proposal(true) }))
	}
	r = h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "weekly", "start_date": today, "confirmed": true})
	if r.Status != 502 || r.errCode() != "AI_OUTPUT_INVALID" {
		t.Fatalf("invalid ai output: %d %v", r.Status, r.Body)
	}
	if after := len(list(h.do("GET", "/api/v1/meal-plans", s.access, nil).Body["data"])); after != before {
		t.Fatal("invalid AI output must not create a plan")
	}
}
