// Package email writes every email NutriQ sends. One layout (layout.html) draws them all; templates.go holds the
// words. Each email also gets a plain-text version, which the log and SMTP drivers use.
package email

import (
	"bytes"
	_ "embed"
	"html/template"
	"regexp"
	"strings"
	"time"

	"github.com/nutriq/backend/internal/notifications/mailer"
)

const (
	// Pictures and the page that opens the app are static files of the Cloudflare Worker (cloudflare/public).
	// Email needs fixed https addresses, so change these when the API moves to its own domain.
	host      = "https://nutriq-api.oainbloom27.workers.dev"
	assetsURL = host + "/email"
	// Mail apps such as Gmail do not open nutriq:// links; this page does. The path after # stays on the phone.
	openURL = host + "/open#"
)

// The same colours as the app's `fields` (apps/mobile/src/theme/tokens.ts).
const (
	yolk  = "#FFC933"
	leaf  = "#BDE8B0"
	lilac = "#D9C8FF"
	sky   = "#BFE3FF"
	peach = "#FFC7B3"
)

// Row is one line of a details list. Rows without a value are left out.
type Row struct{ Label, Value string }

type Section struct{ Title, Body string }

// Email is the content of one message. Empty parts are not drawn.
type Email struct {
	Subject, Preheader string
	Sticker, Tint      string
	Title              string
	Intro              []string
	Code               string
	Rows               []Row
	Sections           []Section
	Button             string
	ButtonURL          template.URL // always built here or from server settings, never from user input
	PasteLabel, Paste  string
	Warning, Note      string
	Unsubscribe        template.URL
}

//go:embed layout.html
var layoutHTML string

var layout = template.Must(template.New("email").Parse(layoutHTML))

// To renders the email for one recipient.
func (e Email) To(address string) mailer.Message {
	rows := e.Rows[:0:0]
	for _, r := range e.Rows {
		if r.Value != "" {
			rows = append(rows, r)
		}
	}
	e.Rows = rows
	m := mailer.Message{To: address, Subject: e.Subject, Preheader: e.Preheader, Body: e.text()}
	var b bytes.Buffer
	// The template and its data are fixed at compile time; if it still fails, the plain text is sent.
	if err := layout.Execute(&b, struct {
		Email
		Assets string
		Year   int
	}{e, assetsURL, time.Now().Year()}); err == nil {
		m.HTML = b.String()
	}
	return m
}

func (e Email) text() string {
	parts := append([]string{e.Title}, e.Intro...)
	if e.Code != "" {
		parts = append(parts, e.Code)
	}
	var rows []string
	for _, r := range e.Rows {
		rows = append(rows, r.Label+": "+r.Value)
	}
	if rows != nil {
		parts = append(parts, strings.Join(rows, "\n"))
	}
	for _, s := range e.Sections {
		parts = append(parts, s.Title+"\n"+s.Body)
	}
	if e.Warning != "" {
		parts = append(parts, e.Warning)
	}
	if e.ButtonURL != "" {
		parts = append(parts, e.Button+":\n"+string(e.ButtonURL))
	}
	if e.Paste != "" {
		parts = append(parts, e.PasteLabel+"\n"+e.Paste)
	}
	if e.Note != "" {
		parts = append(parts, e.Note)
	}
	if e.Unsubscribe != "" {
		parts = append(parts, "Unsubscribe:\n"+string(e.Unsubscribe))
	}
	return strings.Join(parts, "\n\n") + "\n"
}

// inApp is a link that opens a screen of the app, for example inApp("plan/generate").
func inApp(path string) template.URL { return template.URL(openURL + path) }

// linkLike matches what a mail app would turn into a link, such as "example.com" or "https://x".
var linkLike = regexp.MustCompile(`[/:@\\]|\.\pL{2,}`)

// greet is a person's name as an email uses it. Anyone can sign up with any address and any name, so a name that reads
// as a link is left out: it would put a stranger's link in an email from NutriQ.
func greet(name string) string {
	if linkLike.MatchString(name) {
		return "there"
	}
	return name
}

func date(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.UTC().Format("2 January 2006")
}
