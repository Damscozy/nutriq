// Package mailer sends transactional email. The `log` driver is a clearly labelled development implementation
// that prints messages to the server log instead of delivering them.
package mailer

import (
	"context"
	"fmt"
	"log/slog"
	"net/smtp"
	"strings"
	"sync"
	"time"
)

type Message struct {
	To        string
	Subject   string
	Preheader string // the preview line in an inbox
	Body      string // plain text
	HTML      string // optional; the text version is used when it is empty
	// Key names this one email, so sending it again after a timeout cannot deliver it twice. Optional; Ensend only.
	Key string
}

// StatusError is a refusal by the email service.
type StatusError struct {
	Status int
	Detail string // may repeat an address: log it, but do not show or store it
}

func (e *StatusError) Error() string { return fmt.Sprintf("status %d: %s", e.Status, e.Detail) }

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
	}
	content, contentType := m.Body, "text/plain"
	if m.HTML != "" {
		content, contentType = m.HTML, "text/html"
	}
	headers = append(headers, "Content-Type: "+contentType+"; charset=UTF-8")
	msg := strings.Join(headers, "\r\n") + "\r\n\r\n" + content
	return smtp.SendMail(addr, auth, extractAddress(s.From), []string{m.To}, []byte(msg))
}

func extractAddress(from string) string {
	if i := strings.Index(from, "<"); i >= 0 {
		return strings.TrimSuffix(from[i+1:], ">")
	}
	return from
}

// Background sends through Next without making the caller wait: a slow email service must not slow down sign-in.
// Failures are logged, without the message, because it can hold a code.
type Background struct {
	Next Mailer
	wg   sync.WaitGroup
}

func (b *Background) Send(ctx context.Context, m Message) error {
	b.wg.Add(1)
	go func() {
		defer b.wg.Done()
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer cancel()
		if err := b.Next.Send(ctx, m); err != nil {
			slog.ErrorContext(ctx, "send email failed", "subject", m.Subject, "err", err)
		}
	}()
	return nil
}

// Direct is m without the background sending, for callers that need to know whether each email was accepted.
func Direct(m Mailer) Mailer {
	if b, ok := m.(*Background); ok {
		return b.Next
	}
	return m
}

// Wait blocks until every started email is sent or has failed. Call it on shutdown, after the server stops.
func (b *Background) Wait() { b.wg.Wait() }

// Recorder captures messages in memory (tests only).
type Recorder struct{ Sent []Message }

func (r *Recorder) Send(_ context.Context, m Message) error {
	r.Sent = append(r.Sent, m)
	return nil
}
