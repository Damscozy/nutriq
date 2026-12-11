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
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/integrations/openai"
)

const (
	defaultTitle   = "New conversation"
	historyLimit   = 20
	maxContentRune = 2000
)

type Conversation struct {
	ID                 uuid.UUID `json:"id"`
	Title              string    `json:"title"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
	LastMessagePreview *string   `json:"last_message_preview"`
}

type ChatMessage struct {
	ID             uuid.UUID    `json:"id"`
	ConversationID uuid.UUID    `json:"conversation_id"`
	Role           string       `json:"role"`
	Content        string       `json:"content"`
	Status         string       `json:"status"`
	CreatedAt      time.Time    `json:"created_at"`
	Attachments    *Attachments `json:"attachments"`
}

func toMessage(m db.ChatMessage) ChatMessage {
	out := ChatMessage{ID: m.ID, ConversationID: m.ConversationID, Role: m.Role, Content: m.Content, Status: m.Status, CreatedAt: m.CreatedAt.UTC()}
	if len(m.Attachments) > 0 && string(m.Attachments) != "null" {
		var a Attachments
		if json.Unmarshal(m.Attachments, &a) == nil && !a.empty() {
			out.Attachments = &a
		}
	}
	return out
}

// Chat owns conversations and messages. Orchestrator is nil when AI is not configured.
type Chat struct {
	Q            *db.Queries
	Orchestrator *Orchestrator
}

func notFound(err error) error {
	if database.IsNotFound(err) {
		return httpx.ErrNotFound
	}
	return err
}

func (c Chat) Conversations(ctx context.Context, userID uuid.UUID) ([]Conversation, error) {
	rows, err := c.Q.ListConversations(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]Conversation, len(rows))
	for i, r := range rows {
		out[i] = Conversation{ID: r.ID, Title: r.Title, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC()}
		if r.LastMessagePreview != "" {
			p := r.LastMessagePreview
			out[i].LastMessagePreview = &p
		}
	}
	return out, nil
}

func (c Chat) CreateConversation(ctx context.Context, userID uuid.UUID, title string) (Conversation, error) {
	title = httpx.CleanText(title, 80)
	if title == "" {
		title = defaultTitle
	}
	r, err := c.Q.CreateConversation(ctx, db.CreateConversationParams{UserID: userID, Title: title})
	if err != nil {
		return Conversation{}, err
	}
	return Conversation{ID: r.ID, Title: r.Title, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC()}, nil
}

func (c Chat) DeleteConversation(ctx context.Context, userID, id uuid.UUID) error {
	n, err := c.Q.DeleteConversation(ctx, db.DeleteConversationParams{ID: id, UserID: userID})
	if err != nil {
		return err
	}
	if n == 0 {
		return httpx.ErrNotFound
	}
	return nil
}

func (c Chat) Messages(ctx context.Context, userID, convID uuid.UUID, before *time.Time, limit int) ([]ChatMessage, error) {
	if _, err := c.Q.GetConversation(ctx, db.GetConversationParams{ID: convID, UserID: userID}); err != nil {
		return nil, notFound(err)
	}
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	rows, err := c.Q.ListChatMessages(ctx, db.ListChatMessagesParams{ConversationID: convID, UserID: userID, Before: before, Lim: int32(limit)})
	if err != nil {
		return nil, err
	}
	out := make([]ChatMessage, len(rows))
	for i, r := range rows {
		out[i] = toMessage(r)
	}
	return out, nil
}

type SendRequest struct {
	ClientID uuid.UUID `json:"client_id"`
	Content  string    `json:"content"`
}

// Prepared is a validated send request whose user message is persisted (or reused on retry).
type Prepared struct {
	Conv     db.Conversation
	User     db.ChatMessage
	Existing *db.ChatMessage // completed reply for an idempotent replay
}

// Prepare validates and persists the user message. It fails with 503 AI_NOT_CONFIGURED before persisting anything.
func (c Chat) Prepare(ctx context.Context, userID, convID uuid.UUID, req SendRequest) (Prepared, error) {
	if c.Orchestrator == nil {
		return Prepared{}, httpx.NewError(http.StatusServiceUnavailable, httpx.CodeAINotConfigured,
			"The AI assistant is not configured on this server. An administrator needs to add an OpenAI API key.")
	}
	content := strings.TrimSpace(req.Content)
	v := httpx.NewValidator()
	v.Check(req.ClientID != uuid.Nil, "client_id", "is required")
	n := utf8.RuneCountInString(content)
	v.Check(n >= 1 && n <= maxContentRune, "content", "must be between 1 and 2000 characters")
	if err := v.Err(); err != nil {
		return Prepared{}, err
	}
	conv, err := c.Q.GetConversation(ctx, db.GetConversationParams{ID: convID, UserID: userID})
	if err != nil {
		return Prepared{}, notFound(err)
	}
	p := Prepared{Conv: conv}
	prev, err := c.Q.GetChatMessageByClientID(ctx, db.GetChatMessageByClientIDParams{UserID: userID, ClientID: &req.ClientID})
	switch {
	case err == nil:
		if prev.ConversationID != convID || prev.Role != "user" {
			return Prepared{}, httpx.NewError(http.StatusConflict, httpx.CodeConflict, "This client_id was already used for another message.")
		}
		p.User = prev
		reply, err := c.Q.GetReplyTo(ctx, &prev.ID)
		if err == nil {
			if reply.Status == "complete" {
				p.Existing = &reply
				return p, nil
			}
			// The previous reply failed: drop it and regenerate.
			if err := c.Q.DeleteChatMessage(ctx, db.DeleteChatMessageParams{ID: reply.ID, UserID: userID}); err != nil {
				return Prepared{}, err
			}
		} else if !database.IsNotFound(err) {
			return Prepared{}, err
		}
		return p, nil
	case !database.IsNotFound(err):
		return Prepared{}, err
	}
	p.User, err = c.Q.CreateChatMessage(ctx, db.CreateChatMessageParams{ConversationID: convID, UserID: userID, ClientID: &req.ClientID,
		Role: "user", Content: content, Status: "complete"})
	if err != nil {
		return Prepared{}, err
	}
	if conv.Title == defaultTitle {
		title := []rune(content)
		if len(title) > 60 {
			title = append(title[:57], '…')
		}
		_ = c.Q.RenameConversation(ctx, db.RenameConversationParams{ID: convID, UserID: userID, Title: string(title)})
	}
	return p, nil
}

// Respond generates (or replays) the assistant reply, emitting stream events. It always persists a reply:
// a failure is stored with status "error" so the client can retry with the same client_id.
func (c Chat) Respond(ctx context.Context, userID uuid.UUID, p Prepared, emit Emitter) (ChatMessage, error) {
	emit("user_message", toMessage(p.User))
	if p.Existing != nil {
		msg := toMessage(*p.Existing)
		emit("done", msg)
		return msg, nil
	}
	rows, err := c.Q.ListChatMessages(ctx, db.ListChatMessagesParams{ConversationID: p.Conv.ID, UserID: userID, Before: &p.User.CreatedAt, Lim: historyLimit})
	if err != nil {
		return ChatMessage{}, err
	}
	var history []openai.Message
	for _, r := range rows {
		if r.Status == "complete" && r.ID != p.User.ID {
			history = append(history, openai.Message{Role: r.Role, Content: r.Content})
		}
	}
	res, runErr := c.Orchestrator.Run(ctx, userID, history, p.User.Content, emit)
	status, content := "complete", res.Text
	var attach json.RawMessage
	if runErr != nil {
		slog.ErrorContext(ctx, "assistant turn failed", "err", runErr)
		status, content = "error", "Sorry, I couldn’t respond just now. Please try again."
	} else if !res.Attachments.empty() {
		attach, _ = json.Marshal(res.Attachments)
	}
	// Persist even if the client disconnected mid-stream.
	saveCtx := context.WithoutCancel(ctx)
	row, err := c.Q.CreateChatMessage(saveCtx, db.CreateChatMessageParams{ConversationID: p.Conv.ID, UserID: userID, Role: "assistant",
		Content: content, Status: status, Attachments: attach, ReplyTo: &p.User.ID})
	if err != nil {
		return ChatMessage{}, err
	}
	_ = c.Q.TouchConversation(saveCtx, p.Conv.ID)
	msg := toMessage(row)
	if runErr != nil {
		code, text := httpx.CodeAIUnavailable, ErrAIUnavailable.Message
		var he *httpx.Error
		if errors.As(runErr, &he) && he.Status < 500 {
			code, text = he.Code, he.Message
		}
		emit("error", map[string]string{"code": code, "message": text})
		return msg, ErrAIUnavailable.Wrap(runErr)
	}
	emit("done", msg)
	return msg, nil
}

// Suggestions are personalised starter questions built from the profile (no AI call).
func Suggestions(goal, diet *string, hasActivePlan bool) []string {
	out := []string{}
	if !hasActivePlan {
		out = append(out, "Create a weekly meal plan for me")
	} else {
		out = append(out, "What should I eat for dinner tonight?")
	}
	switch deref(goal) {
	case "lose_weight":
		out = append(out, "Suggest filling, lower-calorie Nigerian meals")
	case "gain_weight", "build_muscle":
		out = append(out, "How can I add more protein to my meals?")
	default:
		out = append(out, "Give me ideas for a balanced lunch")
	}
	if d := deref(diet); d == "vegan" || d == "vegetarian" {
		out = append(out, fmt.Sprintf("What are good %s protein sources?", d))
	} else {
		out = append(out, "What are healthy snacks under 200 calories?")
	}
	out = append(out, "How much water should I drink each day?")
	return out
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
