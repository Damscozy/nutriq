// Package messages sends what staff write in the dashboard: push notifications to phones and newsletters by email.
// It also keeps what each person agreed to receive. See docs/messages.md.
package messages

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/notifications/email"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/notifications/push"
)

const (
	channelPush  = "push"
	channelEmail = "email"
	kindNews     = "news"
	kindService  = "service"
)

// screens are what a message may open in the app. The app has the same list (features/reminders, notifications.ts).
var screens = []string{"", "plan", "foods", "progress", "recommendations", "hydration", "subscriptions/paywall"}

var tiers = []string{"free", "plus", "premium"}

type Story struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

// Content is what the person reads. Subject and Stories are only for email.
type Content struct {
	Subject string  `json:"subject,omitempty"`
	Title   string  `json:"title"`
	Body    string  `json:"body"`
	Stories []Story `json:"stories,omitempty"`
	Screen  string  `json:"screen"`
}

// Audience narrows down who gets it. Empty lists mean everyone who may be sent this message.
type Audience struct {
	Tiers     []string `json:"tiers"`
	Countries []string `json:"countries"`
}

type Input struct {
	ID       uuid.UUID `json:"id"`
	Channel  string    `json:"channel"`
	Kind     string    `json:"kind"`
	Content  Content   `json:"content"`
	Audience Audience  `json:"audience"`
}

type Message struct {
	ID         uuid.UUID        `json:"id"`
	Channel    string           `json:"channel"`
	Kind       string           `json:"kind"`
	Status     string           `json:"status"`
	Content    Content          `json:"content"`
	Audience   Audience         `json:"audience"`
	SentBy     *string          `json:"sent_by"`
	CreatedAt  time.Time        `json:"created_at"`
	FinishedAt *time.Time       `json:"finished_at"`
	Counts     map[string]int64 `json:"counts"` // by delivery status
	Errors     map[string]int64 `json:"errors"` // why deliveries failed or were skipped
}

type Preferences struct {
	NewsPush  bool `json:"news_push"`
	NewsEmail bool `json:"news_email"`
	// Asked is false until the person has answered once, so the app knows to ask.
	Asked bool `json:"asked"`
}

type Service struct {
	Q      *db.Queries
	Tx     database.TxRunner
	Push   push.Service
	Mailer mailer.Mailer // must report whether each email was accepted (mailer.Direct)
}

// ---------- what a person agreed to ----------

func (s Service) Preferences(ctx context.Context, uid uuid.UUID) (Preferences, error) {
	p, err := s.Q.GetMessagePreferences(ctx, uid)
	if database.IsNotFound(err) {
		return Preferences{}, nil
	}
	return Preferences{NewsPush: p.NewsPush, NewsEmail: p.NewsEmail, Asked: err == nil}, err
}

func (s Service) SetPreferences(ctx context.Context, uid uuid.UUID, newsPush, newsEmail bool) (Preferences, error) {
	p, err := s.Q.PutMessagePreferences(ctx, db.PutMessagePreferencesParams{UserID: uid, NewsPush: newsPush, NewsEmail: newsEmail})
	return Preferences{NewsPush: p.NewsPush, NewsEmail: p.NewsEmail, Asked: true}, err
}

func (s Service) Unsubscribe(ctx context.Context, token uuid.UUID) error {
	n, err := s.Q.UnsubscribeEmail(ctx, token)
	if err == nil && n == 0 {
		return httpx.ErrNotFound
	}
	return err
}

// ---------- the dashboard ----------

func (a *Audience) clean(v *httpx.Validator) {
	list := func(in []string, change func(string) string) []string {
		out := []string{}
		for _, x := range in {
			if x = change(strings.TrimSpace(x)); x != "" && !slices.Contains(out, x) {
				out = append(out, x)
			}
		}
		return out
	}
	a.Tiers, a.Countries = list(a.Tiers, strings.ToLower), list(a.Countries, strings.ToUpper)
	for _, t := range a.Tiers {
		v.Check(slices.Contains(tiers, t), "tiers", "must be free, plus or premium")
	}
	v.Check(len(a.Countries) <= 50, "countries", "are at most 50")
	for _, c := range a.Countries {
		v.Check(len(c) == 2 && c[0] >= 'A' && c[0] <= 'Z' && c[1] >= 'A' && c[1] <= 'Z', "countries", "must be two-letter codes such as NG")
	}
}

func checkKind(v *httpx.Validator, channel, kind string) {
	v.Check(channel == channelPush || channel == channelEmail, "channel", "must be push or email")
	v.Check(kind == kindNews || kind == kindService && channel == channelPush, "kind", "must be news, or service for a push notification")
}

func (in *Input) clean() error {
	c := &in.Content
	v := httpx.NewValidator()
	text := func(p *string, field string, lo, hi int) {
		*p = strings.TrimSpace(httpx.CleanText(*p, hi+1))
		n := utf8.RuneCountInString(*p)
		v.Check(n >= lo, field, "is too short")
		v.Check(n <= hi, field, "is too long")
	}
	line := func(p *string) { *p = strings.Join(strings.Fields(*p), " ") }
	checkKind(v, in.Channel, in.Kind)
	in.Audience.clean(v)
	v.Check(slices.Contains(screens, c.Screen), "screen", "is not a screen a message can open")
	line(&c.Title)
	if in.Channel == channelEmail {
		line(&c.Subject)
		text(&c.Subject, "subject", 3, 100)
		text(&c.Title, "title", 3, 80)
		text(&c.Body, "body", 10, 3000)
		v.Check(len(c.Stories) <= 8, "stories", "are at most 8")
		for i := range c.Stories {
			line(&c.Stories[i].Title)
			line(&c.Stories[i].Body)
			text(&c.Stories[i].Title, "stories", 3, 80)
			text(&c.Stories[i].Body, "stories", 3, 1500)
		}
	} else {
		// Longer texts are cut off on the lock screen.
		c.Subject, c.Stories = "", nil
		line(&c.Body)
		text(&c.Title, "title", 3, 50)
		text(&c.Body, "body", 3, 178)
	}
	return v.Err()
}

type Reach struct {
	People int64 `json:"people"`
	Phones int64 `json:"phones"`
}

// Reach counts who would get a message now.
func (s Service) Reach(ctx context.Context, channel, kind string, a Audience) (Reach, error) {
	v := httpx.NewValidator()
	checkKind(v, channel, kind)
	a.clean(v)
	if err := v.Err(); err != nil {
		return Reach{}, err
	}
	r, err := s.Q.CountMessageRecipients(ctx, db.CountMessageRecipientsParams{Channel: channel, Kind: kind, Tiers: a.Tiers, Countries: a.Countries})
	return Reach(r), err
}

func conflict(msg string) error { return httpx.NewError(http.StatusConflict, httpx.CodeConflict, msg) }

// Send queues a message for everyone in its audience. Sender delivers it in the background. The same id again returns
// the first message instead of sending another.
func (s Service) Send(ctx context.Context, actor uuid.UUID, in Input) (Message, error) {
	if in.ID == uuid.Nil {
		return Message{}, httpx.Validation(map[string]string{"id": "is required"})
	}
	if err := in.clean(); err != nil {
		return Message{}, err
	}
	content, err := json.Marshal(in.Content)
	if err != nil {
		return Message{}, err
	}
	audience, err := json.Marshal(in.Audience)
	if err != nil {
		return Message{}, err
	}
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		n, err := q.InsertMessage(ctx, db.InsertMessageParams{ID: in.ID, Channel: in.Channel, Kind: in.Kind, Content: content, Audience: audience, CreatedBy: &actor})
		if err != nil || n == 0 {
			return err
		}
		n, err = q.QueueMessage(ctx, db.QueueMessageParams{MessageID: in.ID, Channel: in.Channel, Kind: in.Kind, Tiers: in.Audience.Tiers, Countries: in.Audience.Countries})
		if err != nil {
			return err
		}
		if n == 0 {
			return conflict("Nobody can receive this message yet.")
		}
		return audit(ctx, q, actor, in.ID, "sent", map[string]any{"channel": in.Channel, "kind": in.Kind, "title": in.Content.Title, "audience": in.Audience, "recipients": n})
	})
	if err != nil {
		return Message{}, err
	}
	return s.Get(ctx, in.ID)
}

func audit(ctx context.Context, q *db.Queries, actor, id uuid.UUID, action string, changes any) error {
	b, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	return q.InsertAdminAudit(ctx, db.InsertAdminAuditParams{Entity: "message", EntityKey: id.String(), Action: action, ActorUserID: &actor, Changes: b})
}

// Test sends the message only to the person who is writing it, whatever they agreed to.
func (s Service) Test(ctx context.Context, actor uuid.UUID, in Input) error {
	if err := in.clean(); err != nil {
		return err
	}
	if in.Channel == channelEmail {
		u, err := s.Q.GetUserByID(ctx, actor)
		if err != nil {
			return err
		}
		m := newsletter(in.Content, "test", u.Email)
		m.Subject = "Test: " + m.Subject
		if err := s.Mailer.Send(ctx, m); err != nil {
			slog.ErrorContext(ctx, "test newsletter failed", "err", err)
			return httpx.NewError(http.StatusBadGateway, httpx.CodeServiceUnavailable, "The email service did not accept the test. Look at Live health.")
		}
		return nil
	}
	devices, err := s.Q.ListDevices(ctx, actor)
	if err != nil {
		return err
	}
	if len(devices) == 0 {
		return conflict("No phone to test on. Sign in to the NutriQ app with this account and allow notifications first.")
	}
	var msgs []push.Message
	for _, d := range devices[:min(len(devices), push.MaxBatch)] {
		msgs = append(msgs, notification(uuid.New(), in.Content, d.PushToken))
	}
	tickets, err := s.Push.Send(ctx, msgs)
	if err != nil {
		slog.ErrorContext(ctx, "test notification failed", "err", err)
		return httpx.NewError(http.StatusBadGateway, httpx.CodeServiceUnavailable, "The push service did not accept the test. Look at Live health.")
	}
	failed := ""
	for i, t := range tickets {
		if t.Error == "" {
			return nil
		}
		failed = t.Error
		if t.Error == push.NotRegistered {
			if err := s.Q.DeleteDeviceToken(ctx, msgs[i].To); err != nil {
				return err
			}
		}
	}
	return conflict("The push service refused the test: " + failed + ".")
}

func (s Service) Cancel(ctx context.Context, actor, id uuid.UUID) (Message, error) {
	if _, err := s.Get(ctx, id); err != nil {
		return Message{}, err
	}
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		n, err := q.CancelMessage(ctx, id)
		if err != nil {
			return err
		}
		if n == 0 {
			return conflict("This message has already finished.")
		}
		if err := q.SkipQueued(ctx); err != nil {
			return err
		}
		return audit(ctx, q, actor, id, "cancelled", map[string]any{})
	})
	if err != nil {
		return Message{}, err
	}
	return s.Get(ctx, id)
}

func (s Service) Get(ctx context.Context, id uuid.UUID) (Message, error) {
	l, err := s.list(ctx, db.ListMessagesParams{ID: &id, Lim: 1})
	if err == nil && len(l) == 0 {
		return Message{}, httpx.ErrNotFound
	}
	if err != nil {
		return Message{}, err
	}
	return l[0], nil
}

type Page struct {
	Items      []Message  `json:"items"`
	NextBefore *time.Time `json:"next_before"`
}

const pageSize = 20

func (s Service) List(ctx context.Context, before *time.Time) (Page, error) {
	l, err := s.list(ctx, db.ListMessagesParams{Before: before, Lim: pageSize})
	out := Page{Items: l}
	if len(l) == pageSize {
		out.NextBefore = &l[len(l)-1].CreatedAt
	}
	return out, err
}

func (s Service) list(ctx context.Context, p db.ListMessagesParams) ([]Message, error) {
	rows, err := s.Q.ListMessages(ctx, p)
	if err != nil {
		return nil, err
	}
	out, ids, at := make([]Message, 0, len(rows)), make([]uuid.UUID, 0, len(rows)), map[uuid.UUID]int{}
	for i, r := range rows {
		m := Message{ID: r.Message.ID, Channel: r.Message.Channel, Kind: r.Message.Kind, Status: r.Message.Status, SentBy: r.Sender,
			CreatedAt: r.Message.CreatedAt.UTC(), FinishedAt: r.Message.FinishedAt, Counts: map[string]int64{}, Errors: map[string]int64{}}
		if err := json.Unmarshal(r.Message.Content, &m.Content); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(r.Message.Audience, &m.Audience); err != nil {
			return nil, err
		}
		out, ids, at[m.ID] = append(out, m), append(ids, m.ID), i
	}
	counts, err := s.Q.CountDeliveries(ctx, ids)
	for _, c := range counts {
		m := out[at[c.MessageID]]
		m.Counts[c.Status] += c.Total
		if c.Error != "" {
			m.Errors[c.Error] += c.Total
		}
	}
	return out, err
}

// ---------- drawing ----------

func newsletter(c Content, token, to string) mailer.Message {
	stories := make([]email.Section, 0, len(c.Stories))
	for _, s := range c.Stories {
		stories = append(stories, email.Section(s))
	}
	return email.Newsletter(c.Subject, c.Title, c.Body, stories, c.Screen, email.UnsubscribeURL(token)).To(to)
}

func notification(id uuid.UUID, c Content, token string) push.Message {
	return push.Message{To: token, Title: c.Title, Body: c.Body, Key: id.String(), Data: map[string]string{"kind": "message", "screen": c.Screen}}
}
