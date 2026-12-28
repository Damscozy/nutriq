package httpx

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestErrors(t *testing.T) {
	base := NewError(http.StatusBadRequest, CodeValidation, "bad input").WithDetails(map[string]string{"a": "required"})
	if got := base.Error(); got != "VALIDATION_FAILED: bad input" {
		t.Errorf("Error() = %q", got)
	}
	if base.Unwrap() != nil {
		t.Errorf("Unwrap() = %v, want nil", base.Unwrap())
	}
	cause := errors.New("boom")
	wrapped := base.Wrap(cause)
	if !errors.Is(wrapped, cause) {
		t.Error("Wrap() did not preserve cause")
	}
	if got := wrapped.Error(); !strings.Contains(got, "boom") {
		t.Errorf("wrapped Error() = %q", got)
	}

	if AsError(base) != base {
		t.Error("AsError should return *Error as-is")
	}
	internal := AsError(cause)
	if internal.Code != CodeInternal || internal.Status != http.StatusInternalServerError || !errors.Is(internal, cause) {
		t.Errorf("AsError(cause) = %+v", internal)
	}
}

func TestRespondAndFail(t *testing.T) {
	ctx := WithRequestID(context.Background(), "req-123")
	if RequestID(ctx) != "req-123" {
		t.Errorf("RequestID = %q, want req-123", RequestID(ctx))
	}

	rec := httptest.NewRecorder()
	JSON(rec, http.StatusCreated, map[string]string{"ok": "yes"})
	if rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), `"data":{"ok":"yes"}`) {
		t.Errorf("JSON response: code=%d body=%s", rec.Code, rec.Body.String())
	}

	rec2 := httptest.NewRecorder()
	NoContent(rec2)
	if rec2.Code != http.StatusNoContent {
		t.Errorf("NoContent code = %d", rec2.Code)
	}

	rec3 := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/", nil).WithContext(ctx)
	Fail(rec3, req, errors.New("secret db failure"))
	if rec3.Code != http.StatusInternalServerError {
		t.Errorf("Fail code = %d", rec3.Code)
	}
	var body struct {
		Error errorBody `json:"error"`
	}
	if err := json.Unmarshal(rec3.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Error.Code != CodeInternal || body.Error.RequestID != "req-123" || strings.Contains(body.Error.Message, "secret") {
		t.Errorf("Fail body = %+v", body.Error)
	}
}

func TestDecode(t *testing.T) {
	type payload struct {
		Count int `json:"count"`
	}
	cases := []struct {
		name     string
		ct       string
		body     string
		maxBytes int64
		wantErr  string
	}{
		{"bad content type", "text/plain", `{"count":1}`, 1024, "Content-Type"},
		{"empty body", "application/json", "", 1024, "required"},
		{"too large", "application/json", `{"count":123456}`, 5, "too large"},
		{"wrong field type", "application/json", `{"count":"abc"}`, 1024, CodeValidation},
		{"unknown field", "application/json", `{"extra":1}`, 1024, CodeValidation},
		{"invalid json", "application/json", `{bad`, 1024, "not valid JSON"},
		{"trailing json", "application/json", `{"count":1}{"count":2}`, 1024, "single JSON object"},
		{"valid", "application/json; charset=utf-8", `{"count":42}`, 1024, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, "/", bytes.NewBufferString(tc.body))
			if tc.ct != "" {
				req.Header.Set("Content-Type", tc.ct)
			}
			var dst payload
			var err error
			if tc.maxBytes == 1024 {
				err = Decode(rec, req, &dst)
			} else {
				err = DecodeLimit(rec, req, &dst, tc.maxBytes)
			}
			if tc.wantErr == "" {
				if err != nil || dst.Count != 42 {
					t.Fatalf("Decode err=%v dst=%+v", err, dst)
				}
			} else if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("Decode err=%v, want substring %q", err, tc.wantErr)
			}
		})
	}
}

func TestValidatorAndHelpers(t *testing.T) {
	v := NewValidator()
	if !v.Valid() || v.Err() != nil {
		t.Fatal("fresh validator should be valid")
	}
	v.Check(true, "ok", "ignored")
	v.Check(false, "email", "first")
	v.Add("email", "second")
	if v.Valid() || v.Err() == nil {
		t.Fatal("validator with error should not be valid")
	}
	if got := AsError(v.Err()).Details["email"]; got != "first" {
		t.Errorf("Details[email] = %q, want first", got)
	}

	if IsEmail(strings.Repeat("a", 255)) || IsEmail("no-dot@example") || !IsEmail("u@example.com") {
		t.Error("IsEmail check failed")
	}
	if _, ok := ParseDate("2026-12-28"); !ok {
		t.Error("ParseDate valid failed")
	}
	if _, ok := ParseDate("not-a-date"); ok {
		t.Error("ParseDate invalid should fail")
	}
	if got := CleanText("  hi\x00\nthere  ", 4); got != "hi\nt" {
		t.Errorf("CleanText = %q", got)
	}
	if got := CleanTokens([]string{" A ", "a", "", "b", "c"}, 5, 2); len(got) != 2 || got[0] != "a" || got[1] != "b" {
		t.Errorf("CleanTokens = %v", got)
	}
}
