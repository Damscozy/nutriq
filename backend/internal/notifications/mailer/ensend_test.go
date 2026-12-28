package mailer

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func TestEnsendSend(t *testing.T) {
	status := http.StatusOK
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/send/mail" || r.Header.Get("Authorization") != "Bearer test-key" {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		if err := json.NewDecoder(r.Body).Decode(&got); err != nil {
			t.Error(err)
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte("sender not allowed"))
	}))
	defer srv.Close()

	e := Ensend{APIKey: "test-key", From: "NutriQ <hello@example.com>", BaseURL: srv.URL}
	msg := Message{To: "ada@example.com", Subject: "Verify", Preheader: "Your code", Body: "Hi Ada,\n\n123456", HTML: "<p>123456</p>"}
	if err := e.Send(context.Background(), msg); err != nil {
		t.Fatal(err)
	}
	want := map[string]any{
		"subject": "Verify", "message": msg.HTML, "preheader": "Your code",
		"sender":     map[string]any{"name": "NutriQ", "address": "hello@example.com"},
		"recipients": []any{map[string]any{"address": "ada@example.com"}},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("payload = %v", got)
	}

	status = http.StatusForbidden
	err := e.Send(context.Background(), msg)
	if err == nil || !strings.Contains(err.Error(), "403: sender not allowed") || strings.Contains(err.Error(), "test-key") {
		t.Fatalf("err = %v", err)
	}
}
