package assistant

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/integrations/openai"
	"github.com/nutriq/backend/internal/tracking"
)

const insightsDisclaimer = "These observations describe patterns in your logs. They are not medical advice and do not show that one thing caused another."

// InsightWriter turns a progress summary into short, non-causal observations.
type InsightWriter struct{ LLM openai.LLM }

var insightTool = openai.ToolDef{Name: "report_insights", Description: "Report insights about the user's progress.",
	Parameters: schema(`{"type":"object","required":["summary","observations"],"additionalProperties":false,"properties":{
 "summary":{"type":"string","maxLength":400},"observations":{"type":"array","maxItems":5,"items":{"type":"string","maxLength":200}}}}`)}

func (w InsightWriter) Insights(ctx context.Context, userID uuid.UUID, sum tracking.ProgressSummary) (tracking.Insight, error) {
	data, _ := json.Marshal(sum)
	msgs := []openai.Message{
		{Role: "system", Content: "You summarise a user's nutrition tracking data. Be encouraging and specific, use only the numbers given, " +
			"describe patterns without claiming causation (never say X caused Y), give at most one practical suggestion per observation, " +
			"and never give medical advice."},
		{Role: "user", Content: "Progress data (JSON): " + string(data)},
	}
	res, err := w.LLM.Chat(ctx, openai.Request{Messages: msgs, Tools: []openai.ToolDef{insightTool}, ForceTool: "report_insights", Temperature: 0.3}, nil)
	if err != nil {
		return tracking.Insight{}, ErrAIUnavailable.Wrap(err)
	}
	if len(res.Message.ToolCalls) == 0 {
		return tracking.Insight{}, httpx.NewError(502, httpx.CodeAIOutputInvalid, "The AI couldn’t produce insights this time. Please try again.")
	}
	var out struct {
		Summary      string   `json:"summary"`
		Observations []string `json:"observations"`
	}
	if err := json.Unmarshal([]byte(res.Message.ToolCalls[0].Arguments), &out); err != nil || strings.TrimSpace(out.Summary) == "" {
		return tracking.Insight{}, httpx.NewError(502, httpx.CodeAIOutputInvalid, "The AI couldn’t produce insights this time. Please try again.")
	}
	obs := []string{}
	for _, o := range out.Observations {
		if o = httpx.CleanText(o, 200); o != "" {
			obs = append(obs, o)
		}
	}
	return tracking.Insight{Summary: httpx.CleanText(out.Summary, 400), Observations: obs, Disclaimer: insightsDisclaimer, GeneratedAt: time.Now().UTC()}, nil
}
