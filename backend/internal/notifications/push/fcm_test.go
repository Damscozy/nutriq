package push

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func testServiceAccountJSON(t *testing.T, tokenURI string) string {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate rsa key: %v", err)
	}
	der := x509.MarshalPKCS1PrivateKey(key)
	pemBytes := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: der})
	b, err := json.Marshal(map[string]string{
		"project_id":   "nutriq-diet",
		"client_email": "firebase-adminsdk@nutriq-diet.iam.gserviceaccount.com",
		"private_key":  string(pemBytes),
		"token_uri":    tokenURI,
	})
	if err != nil {
		t.Fatalf("marshal service account: %v", err)
	}
	return string(b)
}

func TestFCMSendsCachesTokenAndMapsErrors(t *testing.T) {
	var tokenCalls, fcmCalls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/token":
			tokenCalls.Add(1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token":"goog-tok","expires_in":3600}`))
		case "/v1/projects/nutriq-diet/messages:send":
			n := fcmCalls.Add(1)
			if r.Header.Get("Authorization") != "Bearer goog-tok" {
				t.Fatalf("unexpected auth header: %q", r.Header.Get("Authorization"))
			}
			var body struct {
				Message struct {
					Token        string            `json:"token"`
					Notification map[string]string `json:"notification"`
				} `json:"message"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatalf("decode fcm body: %v", err)
			}
			switch body.Message.Token {
			case "fcm-ok":
				_, _ = w.Write([]byte(`{"name":"projects/nutriq-diet/messages/1"}`))
			case "fcm-gone":
				w.WriteHeader(http.StatusNotFound)
				_, _ = w.Write([]byte(`{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}`))
			case "fcm-mismatch":
				w.WriteHeader(http.StatusForbidden)
				_, _ = w.Write([]byte(`{"error":{"status":"PERMISSION_DENIED","details":[{"errorCode":"SENDER_ID_MISMATCH"}]}}`))
			default:
				t.Fatalf("unexpected call %d token %q", n, body.Message.Token)
			}
		default:
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
	}))
	defer srv.Close()

	raw := testServiceAccountJSON(t, srv.URL+"/token")
	encoded := base64.StdEncoding.EncodeToString([]byte(raw))
	fcm, err := NewFCM(FCMConfig{
		ServiceAccountJSON: encoded,
		EndpointBase:       srv.URL + "/v1/projects",
		HTTP:               srv.Client(),
	})
	if err != nil {
		t.Fatalf("NewFCM: %v", err)
	}

	tickets, err := fcm.Send(context.Background(), []Message{
		{To: "fcm-ok", Title: "Hi", Body: "Body", Key: "k1", Data: map[string]string{"kind": "message"}},
		{To: "fcm-gone", Title: "Hi", Body: "Body", Key: "k1"},
		{To: "fcm-mismatch", Title: "Hi", Body: "Body", Key: "k1"},
	})
	if err != nil {
		t.Fatalf("Send: %v", err)
	}
	if len(tickets) != 3 {
		t.Fatalf("expected 3 tickets, got %d", len(tickets))
	}
	if tickets[0].ID != "" || tickets[0].Error != "" {
		t.Fatalf("expected clean sync ticket, got %+v", tickets[0])
	}
	if tickets[1].Error != NotRegistered {
		t.Fatalf("expected NotRegistered, got %+v", tickets[1])
	}
	if tickets[2].Error != "MismatchSenderId" {
		t.Fatalf("expected MismatchSenderId, got %+v", tickets[2])
	}

	// Second Send should reuse the cached OAuth token.
	if _, err := fcm.Send(context.Background(), []Message{{To: "fcm-ok", Title: "2", Body: "2"}}); err != nil {
		t.Fatalf("second Send: %v", err)
	}
	if got := tokenCalls.Load(); got != 1 {
		t.Fatalf("expected 1 cached OAuth token call, got %d", got)
	}
	if got := fcmCalls.Load(); got != 4 {
		t.Fatalf("expected 4 FCM send calls, got %d", got)
	}
}

type stubService struct {
	sent     []Message
	tickets  []Ticket
	receipts map[string]string
}

func (s *stubService) Send(_ context.Context, msgs []Message) ([]Ticket, error) {
	s.sent = append(s.sent, msgs...)
	return s.tickets, nil
}

func (s *stubService) Receipts(_ context.Context, _ []string) (map[string]string, error) {
	return s.receipts, nil
}

func TestRouterSplitsExpoAndFCMTokens(t *testing.T) {
	fcm := &stubService{tickets: []Ticket{{}}}
	expo := &stubService{tickets: []Ticket{{ID: "exp-1"}}, receipts: map[string]string{"exp-1": ""}}
	router := Router{FCM: fcm, Expo: expo}

	tickets, err := router.Send(context.Background(), []Message{
		{To: "ExponentPushToken[abc]", Title: "iOS", Body: "B"},
		{To: "native-fcm-token-123", Title: "Android", Body: "B"},
	})
	if err != nil {
		t.Fatalf("Router.Send: %v", err)
	}
	if len(tickets) != 2 || tickets[0].ID != "exp-1" || tickets[1].Error != "" {
		t.Fatalf("unexpected routed tickets: %+v", tickets)
	}
	if len(expo.sent) != 1 || expo.sent[0].To != "ExponentPushToken[abc]" {
		t.Fatalf("unexpected expo messages: %+v", expo.sent)
	}
	if len(fcm.sent) != 1 || fcm.sent[0].To != "native-fcm-token-123" {
		t.Fatalf("unexpected fcm messages: %+v", fcm.sent)
	}
	gotReceipts, err := router.Receipts(context.Background(), []string{"exp-1"})
	if err != nil || len(gotReceipts) != 1 {
		t.Fatalf("unexpected receipts: %v %+v", err, gotReceipts)
	}
}
