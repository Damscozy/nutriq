// Package openai is a minimal Chat Completions client with streaming and function calling (ADR-003).
// The API key lives only in backend configuration; it is never logged or returned to clients.
package openai

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type ToolCall struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}

type Message struct {
	Role       string     `json:"role"` // system | user | assistant | tool
	Content    string     `json:"content"`
	ToolCalls  []ToolCall `json:"tool_calls,omitempty"`
	ToolCallID string     `json:"tool_call_id,omitempty"`
}

type ToolDef struct {
	Name        string          `json:"name"`
	Description string          `json:"description"`
	Parameters  json.RawMessage `json:"parameters"`
}

type Request struct {
	Messages []Message
	Tools    []ToolDef
	// ForceTool, when set, requires the model to call this tool.
	ForceTool   string
	Temperature float64
}

type Response struct {
	Message      Message
	FinishReason string
}

// LLM is what the assistant needs from a model provider. onDelta receives streamed text as it arrives.
type LLM interface {
	Chat(ctx context.Context, req Request, onDelta func(text string)) (Response, error)
}

// ErrUnavailable wraps provider/network failures (mapped to AI_UNAVAILABLE).
var ErrUnavailable = errors.New("ai provider unavailable")

type Client struct {
	APIKey  string
	Model   string
	BaseURL string
	HTTP    *http.Client
}

func New(apiKey, model, baseURL string) *Client {
	return &Client{APIKey: apiKey, Model: model, BaseURL: strings.TrimRight(baseURL, "/"), HTTP: &http.Client{Timeout: 120 * time.Second}}
}

type wireTool struct {
	Type     string  `json:"type"`
	Function ToolDef `json:"function"`
}

type wireToolCall struct {
	Index    int    `json:"index"`
	ID       string `json:"id,omitempty"`
	Type     string `json:"type,omitempty"`
	Function struct {
		Name      string `json:"name,omitempty"`
		Arguments string `json:"arguments"`
	} `json:"function"`
}

type wireMessage struct {
	Role       string         `json:"role"`
	Content    *string        `json:"content"`
	ToolCalls  []wireToolCall `json:"tool_calls,omitempty"`
	ToolCallID string         `json:"tool_call_id,omitempty"`
}

func toWire(m Message) wireMessage {
	w := wireMessage{Role: m.Role, ToolCallID: m.ToolCallID}
	if m.Content != "" || len(m.ToolCalls) == 0 {
		c := m.Content
		w.Content = &c
	}
	for i, tc := range m.ToolCalls {
		wc := wireToolCall{Index: i, ID: tc.ID, Type: "function"}
		wc.Function.Name, wc.Function.Arguments = tc.Name, tc.Arguments
		w.ToolCalls = append(w.ToolCalls, wc)
	}
	return w
}

// Chat streams a chat completion, accumulating text and tool calls.
func (c *Client) Chat(ctx context.Context, req Request, onDelta func(string)) (Response, error) {
	body := map[string]any{"model": c.Model, "stream": true, "temperature": req.Temperature}
	msgs := make([]wireMessage, len(req.Messages))
	for i, m := range req.Messages {
		msgs[i] = toWire(m)
	}
	body["messages"] = msgs
	if len(req.Tools) > 0 {
		tools := make([]wireTool, len(req.Tools))
		for i, t := range req.Tools {
			tools[i] = wireTool{Type: "function", Function: t}
		}
		body["tools"] = tools
		if req.ForceTool != "" {
			body["tool_choice"] = map[string]any{"type": "function", "function": map[string]string{"name": req.ForceTool}}
		}
	}
	raw, _ := json.Marshal(body)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/chat/completions", bytes.NewReader(raw))
	if err != nil {
		return Response{}, err
	}
	httpReq.Header.Set("Authorization", "Bearer "+c.APIKey)
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "text/event-stream")
	res, err := c.HTTP.Do(httpReq)
	if err != nil {
		return Response{}, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 2048))
		// Provider error bodies never contain the key; keep only the status and message for logs.
		var e struct {
			Error struct{ Message, Type, Code string } `json:"error"`
		}
		_ = json.Unmarshal(b, &e)
		return Response{}, fmt.Errorf("%w: status %d: %s", ErrUnavailable, res.StatusCode, e.Error.Message)
	}
	return parseStream(res.Body, onDelta)
}

type chunk struct {
	Choices []struct {
		Delta struct {
			Content   string         `json:"content"`
			ToolCalls []wireToolCall `json:"tool_calls"`
		} `json:"delta"`
		FinishReason *string `json:"finish_reason"`
	} `json:"choices"`
}

func parseStream(r io.Reader, onDelta func(string)) (Response, error) {
	var out Response
	out.Message.Role = "assistant"
	var text strings.Builder
	calls := map[int]*ToolCall{}
	order := []int{}
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 64*1024), 1024*1024)
	for sc.Scan() {
		line := sc.Text()
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "[DONE]" {
			break
		}
		var ch chunk
		if err := json.Unmarshal([]byte(data), &ch); err != nil {
			continue
		}
		for _, c := range ch.Choices {
			if c.Delta.Content != "" {
				text.WriteString(c.Delta.Content)
				if onDelta != nil {
					onDelta(c.Delta.Content)
				}
			}
			for _, tc := range c.Delta.ToolCalls {
				cur, ok := calls[tc.Index]
				if !ok {
					cur = &ToolCall{}
					calls[tc.Index] = cur
					order = append(order, tc.Index)
				}
				if tc.ID != "" {
					cur.ID = tc.ID
				}
				if tc.Function.Name != "" {
					cur.Name = tc.Function.Name
				}
				cur.Arguments += tc.Function.Arguments
			}
			if c.FinishReason != nil {
				out.FinishReason = *c.FinishReason
			}
		}
	}
	if err := sc.Err(); err != nil {
		return out, fmt.Errorf("%w: stream: %v", ErrUnavailable, err)
	}
	out.Message.Content = text.String()
	for _, i := range order {
		out.Message.ToolCalls = append(out.Message.ToolCalls, *calls[i])
	}
	return out, nil
}
