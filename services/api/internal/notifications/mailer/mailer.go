// Package mailer sends transactional email. The `log` driver is a clearly labelled development implementation
// that prints messages to the server log instead of delivering them.
package mailer

import (
	"context"
	"fmt"
	"log/slog"
	"net/smtp"
	"strings"
)

type Message struct {
	To      string
	Subject string
	Body    string
}

type Mailer interface {
	Send(ctx context.Context, m Message) error
}

// Log is the DEV MAILER. It must never be used in production (enforced by config validation).
type Log struct{}

func (Log) Send(ctx context.Context, m Message) error {
	slog.WarnContext(ctx, "DEV MAILER: email not delivered, printed for local development",
		"to", m.To, "subject", m.Subject, "body", m.Body)
	return nil
}

type SMTP struct {
	Host, Username, Password, From string
	Port                           int
}

func (s SMTP) Send(_ context.Context, m Message) error {
	addr := fmt.Sprintf("%s:%d", s.Host, s.Port)
	var auth smtp.Auth
	if s.Username != "" {
		auth = smtp.PlainAuth("", s.Username, s.Password, s.Host)
	}
	headers := []string{
		"From: " + s.From,
		"To: " + m.To,
		"Subject: " + m.Subject,
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
	}
	msg := strings.Join(headers, "\r\n") + "\r\n\r\n" + m.Body
	return smtp.SendMail(addr, auth, extractAddress(s.From), []string{m.To}, []byte(msg))
}

func extractAddress(from string) string {
	if i := strings.Index(from, "<"); i >= 0 {
		return strings.TrimSuffix(from[i+1:], ">")
	}
	return from
}

// Recorder captures messages in memory (tests only).
type Recorder struct{ Sent []Message }

func (r *Recorder) Send(_ context.Context, m Message) error {
	r.Sent = append(r.Sent, m)
	return nil
}
