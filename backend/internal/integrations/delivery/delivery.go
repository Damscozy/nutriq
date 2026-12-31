// Package delivery queries food-delivery platforms (Chowdeck, Glovo Q-Commerce, and Heyfood)
// for live partner menu/catalog listings when credentials are configured, and provides direct
// platform links otherwise.
package delivery

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	DefaultChowdeckBaseURL = "https://api.chowdeck.com/merchant"
	DefaultGlovoBaseURL    = "https://glovo.partner.deliveryhero.io/v2"
)

type Config struct {
	ChowdeckBaseURL      string
	ChowdeckAPIKey       string
	ChowdeckMerchantRefs []string

	GlovoBaseURL   string
	GlovoAPIToken  string
	GlovoChainID   string
	GlovoVendorIDs []string

	HeyfoodBaseURL  string
	HeyfoodAPIToken string

	HTTP *http.Client
}

type Client struct {
	cfg  Config
	http *http.Client
}

func New(cfg Config) *Client {
	if strings.TrimSpace(cfg.ChowdeckBaseURL) == "" {
		cfg.ChowdeckBaseURL = DefaultChowdeckBaseURL
	}
	if strings.TrimSpace(cfg.GlovoBaseURL) == "" {
		cfg.GlovoBaseURL = DefaultGlovoBaseURL
	}
	c := cfg.HTTP
	if c == nil {
		c = &http.Client{Timeout: 8 * time.Second}
	}
	return &Client{cfg: cfg, http: c}
}

type Listing struct {
	Platform  string   `json:"platform"`
	Vendor    string   `json:"vendor,omitempty"`
	Name      string   `json:"name"`
	Price     *float64 `json:"price,omitempty"`
	Currency  string   `json:"currency,omitempty"`
	Available bool     `json:"available"`
	URL       string   `json:"url"`
}

type PlatformResult struct {
	Platform          string    `json:"platform"`
	LiveAPIConfigured bool      `json:"live_api_configured"`
	Items             []Listing `json:"items"`
	SearchURL         string    `json:"search_url"`
	Note              string    `json:"note,omitempty"`
}

func (c *Client) Search(ctx context.Context, query, currency string) []PlatformResult {
	q := strings.TrimSpace(query)
	if currency == "" {
		currency = "NGN"
	}
	return []PlatformResult{
		c.searchChowdeck(ctx, q, currency),
		c.searchGlovo(ctx, q, currency),
		c.searchHeyfood(ctx, q, currency),
	}
}

func (c *Client) searchChowdeck(ctx context.Context, query, currency string) PlatformResult {
	res := PlatformResult{
		Platform:          "chowdeck",
		LiveAPIConfigured: c.cfg.ChowdeckAPIKey != "" && len(c.cfg.ChowdeckMerchantRefs) > 0,
		Items:             []Listing{},
		SearchURL:         "https://chowdeck.com/search?q=" + url.QueryEscape(query),
	}
	if !res.LiveAPIConfigured {
		res.Note = "Chowdeck Merchant API credentials are not configured; share the direct Chowdeck search link."
		return res
	}
	base := strings.TrimRight(c.cfg.ChowdeckBaseURL, "/")
	for _, ref := range c.cfg.ChowdeckMerchantRefs {
		endpoint := fmt.Sprintf("%s/%s/menu", base, url.PathEscape(ref))
		body, err := c.getJSON(ctx, endpoint, c.cfg.ChowdeckAPIKey)
		if err != nil {
			res.Note = "Could not reach Chowdeck menu API; share the direct Chowdeck search link."
			continue
		}
		var parsed struct {
			Data []struct {
				Reference   string  `json:"reference"`
				Name        string  `json:"name"`
				Description string  `json:"description"`
				Price       float64 `json:"price"`
				InStock     *bool   `json:"in_stock"`
				IsAvailable *bool   `json:"is_available"`
			} `json:"data"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			continue
		}
		for _, it := range parsed.Data {
			if !matchesQuery(query, it.Name, it.Description) {
				continue
			}
			avail := true
			if it.InStock != nil {
				avail = *it.InStock
			} else if it.IsAvailable != nil {
				avail = *it.IsAvailable
			}
			price := it.Price / 100.0 // Chowdeck amounts are in kobo / minor units.
			res.Items = append(res.Items, Listing{
				Platform:  "chowdeck",
				Vendor:    ref,
				Name:      it.Name,
				Price:     &price,
				Currency:  currency,
				Available: avail,
				URL:       res.SearchURL,
			})
			if len(res.Items) >= 5 {
				return res
			}
		}
	}
	return res
}

func (c *Client) searchGlovo(ctx context.Context, query, currency string) PlatformResult {
	res := PlatformResult{
		Platform:          "glovo",
		LiveAPIConfigured: c.cfg.GlovoAPIToken != "" && c.cfg.GlovoChainID != "" && len(c.cfg.GlovoVendorIDs) > 0,
		Items:             []Listing{},
		SearchURL:         "https://glovoapp.com/",
	}
	if !res.LiveAPIConfigured {
		res.Note = "Glovo Q-Commerce Partner API credentials are not configured; share the direct Glovo link."
		return res
	}
	base := strings.TrimRight(c.cfg.GlovoBaseURL, "/")
	for _, vid := range c.cfg.GlovoVendorIDs {
		endpoint := fmt.Sprintf("%s/chains/%s/vendors/%s/catalog", base, url.PathEscape(c.cfg.GlovoChainID), url.PathEscape(vid))
		body, err := c.getJSON(ctx, endpoint, c.cfg.GlovoAPIToken)
		if err != nil {
			res.Note = "Could not reach Glovo catalog API; share the direct Glovo link."
			continue
		}
		var parsed struct {
			Products []struct {
				SKU         string   `json:"sku"`
				Name        string   `json:"name"`
				Title       string   `json:"title"`
				Description string   `json:"description"`
				Price       *float64 `json:"price"`
				Active      *bool    `json:"active"`
			} `json:"products"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			continue
		}
		for _, p := range parsed.Products {
			name := p.Name
			if name == "" {
				name = p.Title
			}
			if !matchesQuery(query, name, p.Description) {
				continue
			}
			avail := true
			if p.Active != nil {
				avail = *p.Active
			}
			res.Items = append(res.Items, Listing{
				Platform:  "glovo",
				Vendor:    vid,
				Name:      name,
				Price:     p.Price,
				Currency:  currency,
				Available: avail,
				URL:       res.SearchURL,
			})
			if len(res.Items) >= 5 {
				return res
			}
		}
	}
	return res
}

func (c *Client) searchHeyfood(ctx context.Context, query, currency string) PlatformResult {
	res := PlatformResult{
		Platform:          "heyfood",
		LiveAPIConfigured: c.cfg.HeyfoodBaseURL != "" && c.cfg.HeyfoodAPIToken != "",
		Items:             []Listing{},
		SearchURL:         "https://heyfood.africa/",
	}
	if !res.LiveAPIConfigured {
		res.Note = "Heyfood has no public open-access API; share the direct Heyfood link."
		return res
	}
	endpoint := strings.TrimRight(c.cfg.HeyfoodBaseURL, "/") + "/menu?q=" + url.QueryEscape(query)
	body, err := c.getJSON(ctx, endpoint, c.cfg.HeyfoodAPIToken)
	if err != nil {
		res.Note = "Could not reach Heyfood partner endpoint; share the direct Heyfood link."
		return res
	}
	var parsed struct {
		Items []struct {
			Vendor    string   `json:"vendor"`
			Name      string   `json:"name"`
			Price     *float64 `json:"price"`
			Available *bool    `json:"available"`
			URL       string   `json:"url"`
		} `json:"items"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return res
	}
	for _, it := range parsed.Items {
		if !matchesQuery(query, it.Name, "") {
			continue
		}
		avail := true
		if it.Available != nil {
			avail = *it.Available
		}
		link := it.URL
		if link == "" {
			link = res.SearchURL
		}
		res.Items = append(res.Items, Listing{
			Platform:  "heyfood",
			Vendor:    it.Vendor,
			Name:      it.Name,
			Price:     it.Price,
			Currency:  currency,
			Available: avail,
			URL:       link,
		})
		if len(res.Items) >= 5 {
			break
		}
	}
	return res
}

func (c *Client) getJSON(ctx context.Context, endpoint, bearer string) ([]byte, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return nil, fmt.Errorf("delivery: status %d", res.StatusCode)
	}
	return io.ReadAll(io.LimitReader(res.Body, 2<<20))
}

func matchesQuery(query, name, desc string) bool {
	if query == "" {
		return true
	}
	hay := strings.ToLower(name + " " + desc)
	for _, tok := range strings.Fields(strings.ToLower(query)) {
		if strings.Contains(hay, tok) {
			return true
		}
	}
	return false
}
