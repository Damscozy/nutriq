package mailer

import (
	"context"
	"errors"
	"testing"
)

type failingMailer struct{}

func (failingMailer) Send(context.Context, Message) error { return errors.New("send failed") }

func TestLogBackgroundAndRecorder(t *testing.T) {
	ctx := context.Background()
	msg := Message{To: "u@example.com", Subject: "Hi", Body: "Hello"}

	if err := (Log{}).Send(ctx, msg); err != nil {
		t.Fatalf("Log.Send() = %v", err)
	}

	var rec Recorder
	bg := &Background{Next: &rec}
	if err := bg.Send(ctx, msg); err != nil {
		t.Fatalf("Background.Send() = %v", err)
	}
	bg.Wait()
	if len(rec.Sent) != 1 || rec.Sent[0].To != "u@example.com" {
		t.Fatalf("Recorder.Sent = %+v", rec.Sent)
	}

	bgFail := &Background{Next: failingMailer{}}
	if err := bgFail.Send(ctx, msg); err != nil {
		t.Fatalf("Background.Send(fail) = %v", err)
	}
	bgFail.Wait()
}

func TestExtractAddress(t *testing.T) {
	if got := extractAddress("NutriQ <no-reply@nutriq.local>"); got != "no-reply@nutriq.local" {
		t.Errorf("extractAddress = %q", got)
	}
	if got := extractAddress("plain@nutriq.local"); got != "plain@nutriq.local" {
		t.Errorf("extractAddress(plain) = %q", got)
	}
}
