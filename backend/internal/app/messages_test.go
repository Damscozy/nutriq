package app_test

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/messages"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/notifications/push"
)

type fakePush struct {
	sent     []push.Message
	refuse   map[string]string // token -> error code
	receipts map[string]string
	down     bool
}

func (f *fakePush) Send(_ context.Context, msgs []push.Message) ([]push.Ticket, error) {
	if f.down {
		return nil, errors.New("down")
	}
	f.sent = append(f.sent, msgs...)
	var out []push.Ticket
	for _, m := range msgs {
		out = append(out, push.Ticket{ID: "ticket-" + m.To, Error: f.refuse[m.To]})
	}
	return out, nil
}

func (f *fakePush) Receipts(context.Context, []string) (map[string]string, error) {
	return f.receipts, nil
}

// inbox is a mailer that several emails can go through at once.
type inbox struct {
	mu   sync.Mutex
	sent []mailer.Message
	fail map[string]error
}

func (f *inbox) Send(_ context.Context, m mailer.Message) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := f.fail[m.To]; err != nil {
		return err
	}
	f.sent = append(f.sent, m)
	return nil
}

type messageHarness struct {
	*harness
	push   *fakePush
	mail   *inbox
	sender messages.Sender
	boss   session
}

func newMessages(t *testing.T) *messageHarness {
	p, in := &fakePush{refuse: map[string]string{}}, &inbox{fail: map[string]error{}}
	h := newHarnessWith(t, func(d *app.Deps) { d.Push = p })
	m := &messageHarness{harness: h, push: p, mail: in, boss: h.verifiedUser("boss@example.com")}
	h.execFn(`UPDATE users SET role = 'admin' WHERE id = $1`, m.boss.userID)
	m.sender = messages.Sender{Q: db.New(h.pool), Tx: database.PoolTx{Pool: h.pool}, Push: p, Mailer: in}
	return m
}

func (m *messageHarness) tick() error { return m.sender.Tick(context.Background()) }

func (m *messageHarness) person(email string, newsPush, newsEmail bool) session {
	m.t.Helper()
	s := m.verifiedUser(email)
	if r := m.do("PUT", "/api/v1/me/message-preferences", s.access, map[string]any{"news_push": newsPush, "news_email": newsEmail}); r.Status != 200 {
		m.t.Fatalf("preferences: %d %v", r.Status, r.Body)
	}
	m.phone(s, "ExponentPushToken["+email+"]")
	return s
}

func (m *messageHarness) phone(s session, token string) {
	m.t.Helper()
	if r := m.do("POST", "/api/v1/devices", s.access, map[string]any{"push_token": token, "platform": "android", "timezone": "Africa/Lagos"}); r.Status != 204 {
		m.t.Fatalf("device: %d", r.Status)
	}
}

func pushInput(kind string) map[string]any {
	return map[string]any{"id": uuid.NewString(), "channel": "push", "kind": kind, "content": map[string]any{"title": "New recipes", "body": "Try them today.", "screen": "foods"},
		"audience": map[string]any{"tiers": []string{}, "countries": []string{}}}
}

func emailInput() map[string]any {
	return map[string]any{"id": uuid.NewString(), "channel": "email", "kind": "news", "content": map[string]any{"subject": "Eat well", "title": "Eat well in January",
		"body": "First paragraph.\n\nSecond <b>paragraph</b>.", "screen": "", "stories": []any{map[string]any{"title": "Beans", "body": "Cook them in bulk."}}},
		"audience": map[string]any{"tiers": []string{}, "countries": []string{}}}
}

func (m *messageHarness) send(in map[string]any) map[string]any {
	m.t.Helper()
	r := m.do("POST", "/api/v1/admin/messages", m.boss.access, in)
	if r.Status != 200 {
		m.t.Fatalf("send: %d %v", r.Status, r.Body)
	}
	return r.data()
}

func (m *messageHarness) latest() map[string]any {
	return obj(list(m.do("GET", "/api/v1/admin/messages", m.boss.access, nil).data()["items"])[0])
}

func TestMessagePreferences(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("p@example.com")
	const path = "/api/v1/me/message-preferences"
	if d := h.do("GET", path, s.access, nil).data(); d["asked"] != false || d["news_push"] != false || d["news_email"] != false {
		t.Fatalf("nobody agreed yet: %v", d)
	}
	if r := h.do("PUT", path, s.access, map[string]any{"news_push": true}); r.Status != 422 {
		t.Fatalf("half an answer: %d", r.Status)
	}
	h.do("PUT", path, s.access, map[string]any{"news_push": false, "news_email": true})
	if d := h.do("GET", path, s.access, nil).data(); d["asked"] != true || d["news_push"] != false || d["news_email"] != true {
		t.Fatalf("after answering: %v", d)
	}
	if d := obj(h.do("GET", "/api/v1/me/export", s.access, nil).data()["message_preferences"]); d["news_email"] != true {
		t.Fatalf("export: %v", d)
	}
}

func TestPushMessage(t *testing.T) {
	m := newMessages(t)
	yes := m.person("yes@example.com", true, false)
	m.person("no@example.com", false, true)
	if r := m.do("POST", "/api/v1/admin/messages", yes.access, pushInput("news")); r.Status != 403 {
		t.Fatalf("a customer sent a message: %d", r.Status)
	}

	for kind, want := range map[string]float64{"news": 1, "service": 2} {
		if d := m.do("GET", "/api/v1/admin/messages/reach?channel=push&tiers=&countries=&kind="+kind, m.boss.access, nil).data(); d["phones"] != want {
			t.Fatalf("%s reaches %v", kind, d)
		}
	}
	if d := m.do("GET", "/api/v1/admin/messages/reach?channel=push&kind=service&tiers=plus&countries=", m.boss.access, nil).data(); d["phones"] != 0.0 {
		t.Fatalf("nobody pays yet: %v", d)
	}
	m.grantTier(yes.userID, "plus", time.Hour)
	if d := m.do("GET", "/api/v1/admin/messages/reach?channel=push&kind=service&tiers=plus&countries=", m.boss.access, nil).data(); d["phones"] != 1.0 {
		t.Fatalf("one person pays: %v", d)
	}

	in := pushInput("news")
	m.send(in)
	m.send(in) // the same button pressed twice
	if err := m.tick(); err != nil {
		t.Fatal(err)
	}
	if len(m.push.sent) != 1 || m.push.sent[0].To != "ExponentPushToken[yes@example.com]" || m.push.sent[0].Data["screen"] != "foods" || m.push.sent[0].Key != in["id"] {
		t.Fatalf("sent: %+v", m.push.sent)
	}
	if d := m.latest(); d["status"] != "sent" || obj(d["counts"])["accepted"] != 1.0 {
		t.Fatalf("after sending: %v", d)
	}

	// The receipt says later that the app is gone, so the phone is forgotten.
	m.execFn(`UPDATE message_deliveries SET updated_at = now() - interval '20 minutes'`)
	m.push.receipts = map[string]string{"ticket-ExponentPushToken[yes@example.com]": push.NotRegistered}
	if err := m.tick(); err != nil {
		t.Fatal(err)
	}
	if d := m.latest(); obj(d["counts"])["failed"] != 1.0 || obj(d["errors"])[push.NotRegistered] != 1.0 {
		t.Fatalf("after the receipt: %v", d)
	}
	if n := m.count(`SELECT count(*) FROM devices WHERE user_id = $1`, yes.userID); n != 0 {
		t.Fatalf("%d phones left", n)
	}
	if r := m.do("POST", "/api/v1/admin/messages", m.boss.access, pushInput("news")); r.Status != 409 {
		t.Fatalf("nobody is left to send to: %d", r.Status)
	}
	if n := m.count(`SELECT count(*) FROM messages`); n != 1 {
		t.Fatalf("a message without recipients was kept: %d", n)
	}
}

func TestPushRetriesAndCancel(t *testing.T) {
	m := newMessages(t)
	s := m.person("a@example.com", true, false)
	m.person("b@example.com", true, false)
	m.push.down = true
	m.send(pushInput("news"))
	if err := m.tick(); err == nil {
		t.Fatal("a failing service was not reported")
	}
	if d := m.latest(); d["status"] != "sending" || obj(d["counts"])["queued"] != 2.0 {
		t.Fatalf("waiting: %v", d)
	}
	// One person changes their mind before it is tried again.
	m.do("PUT", "/api/v1/me/message-preferences", s.access, map[string]any{"news_push": false, "news_email": false})
	m.push.down = false
	if err := m.tick(); err != nil {
		t.Fatal(err)
	}
	if d := m.latest(); len(m.push.sent) != 1 || obj(d["counts"])["skipped"] != 1.0 || obj(d["errors"])["no_longer_wanted"] != 1.0 {
		t.Fatalf("changed mind: %v", d)
	}

	// Twenty attempts, then it gives up.
	m.push.down = true
	m.send(pushInput("news"))
	for range 20 {
		_ = m.tick()
	}
	if d := m.latest(); d["status"] != "sent" || obj(d["errors"])["no_answer"] != 1.0 {
		t.Fatalf("gave up: %v", d)
	}

	// A server that stopped in the middle carries on later.
	m.push.down = false
	id := m.send(pushInput("news"))["id"].(string)
	m.execFn(`UPDATE message_deliveries SET status = 'sending', updated_at = now() - interval '6 minutes' WHERE message_id = $1`, id)
	before := len(m.push.sent)
	if err := m.tick(); err != nil || len(m.push.sent) != before+1 {
		t.Fatalf("interrupted: %v, %d sent", err, len(m.push.sent)-before)
	}

	id = m.send(pushInput("service"))["id"].(string)
	cancel := "/api/v1/admin/messages/" + id + "/cancel"
	if r := m.do("POST", cancel, m.boss.access, nil); r.Status != 200 || r.data()["status"] != "cancelled" || obj(r.data()["counts"])["skipped"] != 2.0 {
		t.Fatalf("cancel: %d %v", r.Status, r.Body)
	}
	if r := m.do("POST", cancel, m.boss.access, nil); r.Status != 409 {
		t.Fatalf("cancelled twice: %d", r.Status)
	}
	before = len(m.push.sent)
	if _ = m.tick(); len(m.push.sent) != before {
		t.Fatal("a cancelled message was sent")
	}
	if n := m.count(`SELECT count(*) FROM admin_audit_log WHERE entity = 'message'`); n != 5 {
		t.Fatalf("%d audit rows", n)
	}
}

func TestNewsletter(t *testing.T) {
	m := newMessages(t)
	reader := m.person("reader@example.com", false, true)
	m.person("wrong@example.com", false, true)
	m.person("quiet@example.com", true, false)
	m.mail.fail["wrong@example.com"] = &mailer.StatusError{Status: 422, Detail: "wrong@example.com is not valid"}
	m.send(emailInput())
	if err := m.tick(); err != nil {
		t.Fatal(err)
	}
	if len(m.mail.sent) != 1 {
		t.Fatalf("%d emails", len(m.mail.sent))
	}
	got := m.mail.sent[0]
	if got.To != "reader@example.com" || got.Key == "" || got.Subject != "Eat well" || strings.Contains(got.HTML, "<b>") ||
		!strings.Contains(got.HTML, "First paragraph.</p>") || !strings.Contains(got.HTML, "Cook them in bulk.") {
		t.Fatalf("email: %+v", got)
	}
	if d := m.latest(); d["status"] != "sent" || obj(d["counts"])["sent"] != 1.0 || obj(d["errors"])["status_422"] != 1.0 {
		t.Fatalf("result: %v", d)
	}

	// The link in the email turns newsletters off, without signing in.
	link := regexp.MustCompile(`/unsubscribe#([\w-]+)`).FindStringSubmatch(got.HTML)
	if link == nil {
		t.Fatal("no unsubscribe link")
	}
	for token, want := range map[string]int{"test": 404, uuid.NewString(): 404, link[1]: 204} {
		if r := m.do("POST", "/api/v1/unsubscribe", "", map[string]any{"token": token}); r.Status != want {
			t.Fatalf("unsubscribe %s: %d", token, r.Status)
		}
	}
	if d := m.do("GET", "/api/v1/me/message-preferences", reader.access, nil).data(); d["news_email"] != false {
		t.Fatalf("still subscribed: %v", d)
	}

	// A refused key is the service's problem, not the address's: keep the email for later.
	m.do("PUT", "/api/v1/me/message-preferences", reader.access, map[string]any{"news_push": false, "news_email": true})
	m.mail.fail["reader@example.com"] = &mailer.StatusError{Status: 401}
	m.send(emailInput())
	if err := m.tick(); err == nil || strings.Contains(err.Error(), "@") {
		t.Fatalf("problem: %v", err)
	}
	if d := m.latest(); obj(d["counts"])["queued"] != 1.0 {
		t.Fatalf("not kept: %v", d)
	}
}

func TestMessageChecksAndTest(t *testing.T) {
	m := newMessages(t)
	change := func(in map[string]any, part, key string, v any) map[string]any {
		if part == "" {
			in[key] = v
		} else {
			obj(in[part])[key] = v
		}
		return in
	}
	for name, in := range map[string]map[string]any{
		"service email": change(emailInput(), "", "kind", "service"),
		"no subject":    change(emailInput(), "content", "subject", " "),
		"long push":     change(pushInput("news"), "content", "body", strings.Repeat("a", 179)),
		"screen":        change(pushInput("news"), "content", "screen", "https://example.com"),
		"tier":          change(pushInput("news"), "audience", "tiers", []string{"gold"}),
		"country":       change(pushInput("news"), "audience", "countries", []string{"Nigeria"}),
		"no id":         change(pushInput("news"), "", "id", uuid.Nil.String()),
	} {
		if r := m.do("POST", "/api/v1/admin/messages", m.boss.access, in); r.Status != 422 {
			t.Errorf("%s: %d %v", name, r.Status, r.Body)
		}
	}

	const path = "/api/v1/admin/messages/test"
	if r := m.do("POST", path, m.boss.access, pushInput("news")); r.Status != 409 {
		t.Fatalf("no phone: %d", r.Status)
	}
	m.phone(m.boss, "ExponentPushToken[boss]")
	if r := m.do("POST", path, m.boss.access, pushInput("news")); r.Status != 204 || len(m.push.sent) != 1 {
		t.Fatalf("push test: %d %v", r.Status, r.Body)
	}
	m.push.refuse["ExponentPushToken[boss]"] = "InvalidCredentials"
	if r := m.do("POST", path, m.boss.access, pushInput("news")); r.Status != 409 {
		t.Fatalf("refused test: %d", r.Status)
	}
	if r := m.do("POST", path, m.boss.access, emailInput()); r.Status != 204 || m.harness.mail.Sent[len(m.harness.mail.Sent)-1].Subject != "Test: Eat well" {
		t.Fatalf("email test: %d %v", r.Status, r.Body)
	}
	if n := m.count(`SELECT count(*) FROM messages`); n != 0 {
		t.Fatalf("tests were kept as messages: %d", n)
	}
}
