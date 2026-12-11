package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCORS(t *testing.T) {
	h := CORS([]string{"https://app.nutriq.example"})(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTeapot)
	}))
	do := func(method, origin string, preflight bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "/api/v1", nil)
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		if preflight {
			r.Header.Set("Access-Control-Request-Method", "POST")
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	if w := do("GET", "", false); w.Code != http.StatusTeapot || w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("no origin: %d %v", w.Code, w.Header())
	}
	if w := do("GET", "https://app.nutriq.example", false); w.Code != http.StatusTeapot || w.Header().Get("Access-Control-Allow-Origin") != "https://app.nutriq.example" {
		t.Fatalf("allowed: %d %v", w.Code, w.Header())
	}
	if w := do("OPTIONS", "https://app.nutriq.example", true); w.Code != http.StatusNoContent || w.Header().Get("Access-Control-Allow-Headers") == "" {
		t.Fatalf("preflight: %d %v", w.Code, w.Header())
	}
	if w := do("GET", "https://evil.example", false); w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("disallowed origin got CORS headers: %v", w.Header())
	}
	if w := do("OPTIONS", "https://evil.example", true); w.Code != http.StatusForbidden {
		t.Fatalf("disallowed preflight: %d", w.Code)
	}
	if w := do("GET", "https://app.nutriq.example", false); w.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Fatal("credentials must never be allowed")
	}
}
