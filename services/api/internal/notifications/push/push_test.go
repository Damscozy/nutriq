package push

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
)

func TestExpo(t *testing.T) {
	var path, auth string
	var sent []map[string]any
	status, body := 200, `{"data":[{"status":"ok","id":"t1"},{"status":"error","message":"gone","details":{"error":"DeviceNotRegistered"}},{"status":"error"}]}`
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path, auth, sent = r.URL.Path, r.Header.Get("Authorization"), nil
		_ = json.NewDecoder(r.Body).Decode(&sent)
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	defer srv.Close()
	token := uuid.NewString()
	e := Expo{BaseURL: srv.URL, Token: token}
	msgs := []Message{{To: "a", Title: "Hi", Body: "There", Key: "m1", Data: map[string]string{"screen": "plan"}}, {To: "b"}, {To: "c"}}
	got, err := e.Send(context.Background(), msgs)
	if err != nil || path != "/--/api/v2/push/send" || auth != "Bearer "+token {
		t.Fatalf("send: %v %s", err, path)
	}
	if got[0] != (Ticket{ID: "t1"}) || got[1].Error != NotRegistered || got[2].Error != "Unknown" {
		t.Fatalf("tickets: %+v", got)
	}
	if m := sent[0]; m["to"] != "a" || m["channelId"] != "news" || m["tag"] != "m1" || m["collapseId"] != "m1" || m["data"].(map[string]any)["screen"] != "plan" {
		t.Fatalf("message: %v", m)
	}
	if _, err := e.Send(context.Background(), msgs[:1]); err == nil {
		t.Fatal("three answers for one message were accepted")
	}

	body = `{"data":{"t1":{"status":"ok"},"t2":{"status":"error","details":{"error":"InvalidCredentials"}}}}`
	r, err := e.Receipts(context.Background(), []string{"t1", "t2", "t3"})
	if err != nil || len(r) != 2 || r["t1"] != "" || r["t2"] != "InvalidCredentials" {
		t.Fatalf("receipts: %v %v", r, err)
	}

	status = 503
	if _, err := e.Send(context.Background(), msgs); err == nil {
		t.Fatal("503 was taken as sent")
	}
}
