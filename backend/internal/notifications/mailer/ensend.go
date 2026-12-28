package mailer

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/mail"
	"strings"
	"time"
)

// Ensend sends email through Ensend's REST API (https://docs.ensend.co/email-reference).
type Ensend struct {
	APIKey, From string
	BaseURL      string       // tests only; empty means https://api.ensend.co
	HTTP         *http.Client // empty means http.DefaultClient
}

type ensendParty struct {
	Name    string `json:"name,omitempty"`
	Address string `json:"address"`
}

func (e Ensend) Send(ctx context.Context, m Message) error {
	from, err := mail.ParseAddress(e.From)
	if err != nil {
		return fmt.Errorf("ensend: sender address: %w", err)
	}
	payload := map[string]any{
		"subject":    m.Subject,
		"message":    m.Body,
		"sender":     ensendParty{Name: from.Name, Address: from.Address},
		"recipients": []ensendParty{{Address: m.To}},
	}
	if m.HTML != "" {
		payload["message"] = m.HTML
	}
	if m.Preheader != "" {
		payload["preheader"] = m.Preheader
	}
	if m.Key != "" {
		payload["options"] = map[string]string{"idempotencyKey": m.Key}
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("ensend: %w", err)
	}
	base := e.BaseURL
	if base == "" {
		base = "https://api.ensend.co"
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/send/mail", bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("ensend: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+e.APIKey)
	req.Header.Set("Content-Type", "application/json")
	client := e.HTTP
	if client == nil {
		client = http.DefaultClient
	}
	res, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("ensend: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		detail, _ := io.ReadAll(io.LimitReader(res.Body, 512))
		return fmt.Errorf("ensend: %w", &StatusError{Status: res.StatusCode, Detail: strings.TrimSpace(string(detail))})
	}
	return nil
}
