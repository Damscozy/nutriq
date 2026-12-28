package openai

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestChatStreamsTextAndToolCalls(t *testing.T) {
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer sk-test" || r.URL.Path != "/chat/completions" {
			t.Errorf("bad request %s %s", r.URL.Path, r.Header.Get("Authorization"))
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
		w.Header().Set("Content-Type", "text/event-stream")
		for _, l := range []string{
			`{"choices":[{"delta":{"content":"Hel"}}]}`,
			`{"choices":[{"delta":{"content":"lo"}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"search_food_database","arguments":"{\"que"}}]}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"ry\":\"rice\"}"}}]}}]}`,
			`{"choices":[{"delta":{},"finish_reason":"tool_calls"}]}`,
		} {
			fmt.Fprintf(w, "data: %s\n\n", l)
		}
		fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer srv.Close()
	c := New("sk-test", "gpt-test", srv.URL+"/")
	var deltas []string
	res, err := c.Chat(context.Background(), Request{
		Messages:  []Message{{Role: "system", Content: "s"}, {Role: "assistant", ToolCalls: []ToolCall{{ID: "x", Name: "n", Arguments: "{}"}}}, {Role: "tool", ToolCallID: "x", Content: "{}"}},
		Tools:     []ToolDef{{Name: "search_food_database", Description: "d", Parameters: json.RawMessage(`{"type":"object"}`)}},
		ForceTool: "search_food_database",
	}, func(s string) { deltas = append(deltas, s) })
	if err != nil {
		t.Fatal(err)
	}
	if res.Message.Content != "Hello" || strings.Join(deltas, "|") != "Hel|lo" || res.FinishReason != "tool_calls" {
		t.Fatalf("text: %+v %v", res, deltas)
	}
	if len(res.Message.ToolCalls) != 1 || res.Message.ToolCalls[0].Arguments != `{"query":"rice"}` || res.Message.ToolCalls[0].ID != "call_1" {
		t.Fatalf("tool calls: %+v", res.Message.ToolCalls)
	}
	if got["model"] != "gpt-test" || got["stream"] != true || got["tool_choice"] == nil {
		t.Fatalf("request body: %v", got)
	}
	msgs := got["messages"].([]any)
	if msgs[1].(map[string]any)["content"] != nil || msgs[2].(map[string]any)["tool_call_id"] != "x" {
		t.Fatalf("wire messages: %v", msgs)
	}
}

func TestChatProviderError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(429)
		_, _ = w.Write([]byte(`{"error":{"message":"Rate limit reached"}}`))
	}))
	defer srv.Close()
	_, err := New("sk-test", "m", srv.URL).Chat(context.Background(), Request{}, nil)
	if !errors.Is(err, ErrUnavailable) || strings.Contains(err.Error(), "sk-test") {
		t.Fatalf("err: %v", err)
	}
}
