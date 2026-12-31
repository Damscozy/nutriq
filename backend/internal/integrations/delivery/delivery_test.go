package delivery

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSearchReturnsLinksWhenUnconfigured(t *testing.T) {
	c := New(Config{})
	res := c.Search(context.Background(), "Jollof Rice", "NGN")
	if len(res) != 3 {
		t.Fatalf("expected 3 platforms, got %d", len(res))
	}
	for _, p := range res {
		if p.LiveAPIConfigured {
			t.Fatalf("expected %s to report unconfigured", p.Platform)
		}
		if p.SearchURL == "" {
			t.Fatalf("expected search URL for %s", p.Platform)
		}
	}
}

func TestSearchFetchesLiveChowdeckAndGlovoListings(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/merchant/m-1/menu":
			if r.Header.Get("Authorization") != "Bearer chow-key" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{"data":[{"reference":"item-1","name":"Smoky Jollof Rice & Chicken","description":"Grilled chicken","price":450000,"in_stock":true}]}`))
		case "/v2/chains/ch-1/vendors/v-1/catalog":
			if r.Header.Get("Authorization") != "Bearer glovo-tok" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{"products":[{"sku":"JR-1","name":"Jollof Rice Bowl","price":4200,"active":true}]}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	c := New(Config{
		ChowdeckBaseURL:      srv.URL + "/merchant",
		ChowdeckAPIKey:       "chow-key",
		ChowdeckMerchantRefs: []string{"m-1"},
		GlovoBaseURL:         srv.URL + "/v2",
		GlovoAPIToken:        "glovo-tok",
		GlovoChainID:         "ch-1",
		GlovoVendorIDs:       []string{"v-1"},
		HTTP:                 srv.Client(),
	})

	res := c.Search(context.Background(), "Jollof", "NGN")
	if len(res[0].Items) != 1 || res[0].Items[0].Name != "Smoky Jollof Rice & Chicken" || *res[0].Items[0].Price != 4500 {
		t.Fatalf("unexpected chowdeck items: %+v", res[0].Items)
	}
	if len(res[1].Items) != 1 || res[1].Items[0].Name != "Jollof Rice Bowl" || *res[1].Items[0].Price != 4200 {
		t.Fatalf("unexpected glovo items: %+v", res[1].Items)
	}
	if res[2].LiveAPIConfigured {
		t.Fatalf("expected heyfood unconfigured")
	}
}
