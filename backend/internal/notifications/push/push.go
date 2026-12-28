// Package push sends notifications to phones through Expo's push service (https://docs.expo.dev/push-notifications/).
// Expo hands them to Firebase Cloud Messaging for Android and to Apple for iPhone, with the keys kept in the Expo project.
package push

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Limits of Expo's API for one request.
const (
	MaxBatch    = 100
	MaxReceipts = 1000
)

// NotRegistered means the app was removed from the phone, or its notifications were turned off: forget the token.
const NotRegistered = "DeviceNotRegistered"

type Message struct {
	To, Title, Body string
	Data            map[string]string
	// Key replaces an earlier notification with the same key on the phone, so sending again shows one, not two.
	Key string
}

// Ticket is the answer for one message: an ID to ask for its receipt, or an error code.
type Ticket struct{ ID, Error string }

type Service interface {
	// Send answers in the order of the messages. An error means that none of them was accepted.
	Send(ctx context.Context, msgs []Message) ([]Ticket, error)
	// Receipts gives the final error code by ticket, empty when Firebase or Apple took the notification. Tickets without
	// an answer yet are left out.
	Receipts(ctx context.Context, tickets []string) (map[string]string, error)
}

type Expo struct {
	Token   string // only when the Expo project requires an access token for push
	BaseURL string // tests only; empty means https://exp.host
	HTTP    *http.Client
}

// channel is the Android notification channel the app creates (apps/mobile, notifications.ts).
const channel = "news"

type answer struct {
	Status  string `json:"status"`
	ID      string `json:"id"`
	Details struct {
		Error string `json:"error"`
	} `json:"details"`
}

func (a answer) code() string {
	if a.Status == "ok" {
		return ""
	}
	if a.Details.Error == "" {
		return "Unknown"
	}
	return a.Details.Error
}

func (e Expo) Send(ctx context.Context, msgs []Message) ([]Ticket, error) {
	out := make([]map[string]any, 0, len(msgs))
	for _, m := range msgs {
		out = append(out, map[string]any{"to": m.To, "title": m.Title, "body": m.Body, "data": m.Data, "sound": "default",
			"channelId": channel, "tag": m.Key, "collapseId": m.Key, "ttl": int((24 * time.Hour).Seconds())})
	}
	var res []answer
	if err := e.post(ctx, "send", out, &res); err != nil {
		return nil, err
	}
	if len(res) != len(msgs) {
		return nil, fmt.Errorf("push: %d answers for %d messages", len(res), len(msgs))
	}
	tickets := make([]Ticket, len(res))
	for i, a := range res {
		tickets[i] = Ticket{ID: a.ID, Error: a.code()}
	}
	return tickets, nil
}

func (e Expo) Receipts(ctx context.Context, tickets []string) (map[string]string, error) {
	var res map[string]answer
	if err := e.post(ctx, "getReceipts", map[string]any{"ids": tickets}, &res); err != nil {
		return nil, err
	}
	out := make(map[string]string, len(res))
	for id, a := range res {
		out[id] = a.code()
	}
	return out, nil
}

func (e Expo) post(ctx context.Context, action string, in, out any) error {
	body, err := json.Marshal(in)
	if err != nil {
		return fmt.Errorf("push: %w", err)
	}
	base := e.BaseURL
	if base == "" {
		base = "https://exp.host"
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/--/api/v2/push/"+action, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("push: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	if e.Token != "" {
		req.Header.Set("Authorization", "Bearer "+e.Token)
	}
	client := e.HTTP
	if client == nil {
		client = http.DefaultClient
	}
	res, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("push: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		detail, _ := io.ReadAll(io.LimitReader(res.Body, 512))
		return fmt.Errorf("push: status %d: %s", res.StatusCode, strings.TrimSpace(string(detail)))
	}
	var wrap struct {
		Data json.RawMessage `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&wrap); err != nil {
		return fmt.Errorf("push: %w", err)
	}
	if err := json.Unmarshal(wrap.Data, out); err != nil {
		return fmt.Errorf("push: %w", err)
	}
	return nil
}
