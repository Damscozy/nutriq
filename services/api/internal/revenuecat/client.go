// Package revenuecat is a small client for the parts of RevenueCat's REST API v2 that the admin dashboard uses:
// reading products and their live store prices, and changing prices through a store state plan (create, plan, review,
// apply). Nothing reaches a store until a plan is applied. The key is a v2 secret key and stays on the server.
package revenuecat

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Client struct {
	BaseURL   string
	APIKey    string
	ProjectID string
	HTTP      *http.Client
}

func New(baseURL, apiKey, projectID string) *Client {
	return &Client{BaseURL: strings.TrimRight(baseURL, "/"), APIKey: apiKey, ProjectID: projectID, HTTP: &http.Client{Timeout: 25 * time.Second}}
}

// APIError is an answer from RevenueCat that refused the request. Message is RevenueCat's own explanation; it is about
// the project's configuration, so it is safe to show to an admin.
type APIError struct {
	Status  int    `json:"-"`
	Type    string `json:"type"`
	Message string `json:"message"`
}

func (e *APIError) Error() string {
	return fmt.Sprintf("revenuecat %d %s: %s", e.Status, e.Type, e.Message)
}

// Refused reports whether RevenueCat understood and declined the request, so it certainly did nothing. A timeout or a
// server error leaves that open.
func Refused(err error) bool {
	var e *APIError
	return errors.As(err, &e) && e.Status >= 400 && e.Status < 500
}

type App struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Type     string `json:"type"` // app_store | play_store | test_store | ...
	AppStore *struct {
		KeyConfigured bool `json:"app_store_connect_api_key_configured"`
	} `json:"app_store"`
	PlayStore *struct {
		CredentialsConfigured bool `json:"play_service_account_credentials_configured"`
	} `json:"play_store"`
}

// StoreConnected reports whether RevenueCat holds the credentials it needs to read and change this app's prices.
func (a App) StoreConnected() bool {
	switch a.Type {
	case "app_store":
		return a.AppStore != nil && a.AppStore.KeyConfigured
	case "play_store":
		return a.PlayStore != nil && a.PlayStore.CredentialsConfigured
	}
	return a.Type == "test_store"
}

type Product struct {
	ID              string `json:"id"`
	StoreIdentifier string `json:"store_identifier"`
	AppID           string `json:"app_id"`
	DisplayName     string `json:"display_name"`
	State           string `json:"state"`
}

type Price struct {
	AmountMicros int64   `json:"amount_micros"`
	Currency     string  `json:"currency,omitempty"`
	StartDate    *string `json:"start_date,omitempty"`
}

type StoreState struct {
	ProductID   string `json:"product_id"`
	Store       string `json:"store"`
	StoreStatus struct {
		Status    string  `json:"status"`
		RawStatus *string `json:"raw_store_status"`
	} `json:"store_status"`
	Common struct {
		Pricing struct {
			Currency  map[string]Price `json:"currency_prices"`
			Territory map[string]Price `json:"territory_prices"`
		} `json:"pricing"`
	} `json:"common"`
	StoreState struct {
		Scheduled map[string]Price `json:"scheduled_territory_prices"`
	} `json:"store_state"`
	FetchedAt *time.Time `json:"store_fetched_at"`
}

type DesiredState struct {
	ProductID  string         `json:"product_id"`
	Store      string         `json:"store"`
	Common     map[string]any `json:"common"`
	StoreState map[string]any `json:"store_state,omitempty"`
}

type Diff struct {
	Field string `json:"field"`
	From  any    `json:"from_value"`
	To    any    `json:"to_value"`
}

type Warning struct {
	Severity string `json:"severity"` // info | warning | blocker
	Field    string `json:"field"`
	Message  string `json:"message"`
}

type PlanItem struct {
	ProductID         *string   `json:"product_id"`
	StoreIdentifier   *string   `json:"store_identifier"`
	Action            string    `json:"action"`
	Diff              []Diff    `json:"diff"`
	Warnings          []Warning `json:"warnings"`
	ErrorMessage      *string   `json:"error_message"`
	ApplyStatus       *string   `json:"apply_status"`
	ApplyErrorMessage *string   `json:"apply_error_message"`
}

type Plan struct {
	ID           string     `json:"id"`
	Status       string     `json:"status"`
	Actions      []string   `json:"actions"`
	PlanItems    []PlanItem `json:"plan_items"`
	Warnings     []Warning  `json:"warnings"`
	ErrorMessage *string    `json:"error_message"`
}

func (c *Client) do(ctx context.Context, method, path string, body, out any) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.BaseURL+"/projects/"+url.PathEscape(c.ProjectID)+path, rd)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.APIKey)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return fmt.Errorf("revenuecat unreachable: %w", err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err != nil {
		return fmt.Errorf("revenuecat read: %w", err)
	}
	if res.StatusCode >= 300 {
		e := &APIError{Status: res.StatusCode}
		_ = json.Unmarshal(raw, e)
		if e.Message == "" {
			e.Message = http.StatusText(res.StatusCode)
		}
		return e
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("revenuecat decode: %w", err)
	}
	return nil
}

type page[T any] struct {
	Items    []T     `json:"items"`
	NextPage *string `json:"next_page"`
}

func list[T any](ctx context.Context, c *Client, path string, id func(T) string) ([]T, error) {
	var out []T
	after := ""
	for range 20 { // a safety stop well above any real catalogue
		q := "?limit=100"
		if after != "" {
			q += "&starting_after=" + url.QueryEscape(after)
		}
		var p page[T]
		if err := c.do(ctx, http.MethodGet, path+q, nil, &p); err != nil {
			return nil, err
		}
		out = append(out, p.Items...)
		if p.NextPage == nil || len(p.Items) == 0 {
			break
		}
		after = id(p.Items[len(p.Items)-1])
	}
	return out, nil
}

func (c *Client) Apps(ctx context.Context) ([]App, error) {
	return list(ctx, c, "/apps", func(a App) string { return a.ID })
}

func (c *Client) Products(ctx context.Context) ([]Product, error) {
	return list(ctx, c, "/products", func(p Product) string { return p.ID })
}

// StoreState reads a product live from its store.
func (c *Client) StoreState(ctx context.Context, productID string) (StoreState, error) {
	var out StoreState
	err := c.do(ctx, http.MethodGet, "/products/"+url.PathEscape(productID)+"/store_state", nil, &out)
	return out, err
}

// CreatePlan saves a draft. RevenueCat keeps one open plan per project and answers 423 while another is open.
func (c *Client) CreatePlan(ctx context.Context, states []DesiredState) (Plan, error) {
	var out Plan
	err := c.do(ctx, http.MethodPost, "/store_state/plans", map[string]any{"desired_states": states}, &out)
	if err == nil && out.ID == "" {
		err = errors.New("revenuecat: plan without an id")
	}
	return out, err
}

func (c *Client) GetPlan(ctx context.Context, id string) (Plan, error) {
	var out Plan
	err := c.do(ctx, http.MethodGet, "/store_state/plans/"+url.PathEscape(id), nil, &out)
	return out, err
}

func (c *Client) action(ctx context.Context, id, action string) error {
	return c.do(ctx, http.MethodPost, "/store_state/plans/"+url.PathEscape(id)+"/actions/"+action, struct{}{}, nil)
}

// StartPlanning asks RevenueCat to compare the draft with the store. It runs in the background; poll GetPlan.
func (c *Client) StartPlanning(ctx context.Context, id string) error {
	return c.action(ctx, id, "plan")
}

// Apply writes the plan to the store. It runs in the background; poll GetPlan.
func (c *Client) Apply(ctx context.Context, id string) error { return c.action(ctx, id, "apply") }

func (c *Client) Discard(ctx context.Context, id string) error { return c.action(ctx, id, "discard") }
