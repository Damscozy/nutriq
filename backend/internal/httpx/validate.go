package httpx

import (
	"net/mail"
	"regexp"
	"strings"
	"time"
	"unicode"
)

// Validator collects per-field validation messages.
type Validator struct{ fields map[string]string }

func NewValidator() *Validator { return &Validator{fields: map[string]string{}} }

func (v *Validator) Check(ok bool, field, msg string) {
	if !ok {
		if _, exists := v.fields[field]; !exists {
			v.fields[field] = msg
		}
	}
}

func (v *Validator) Add(field, msg string) { v.Check(false, field, msg) }

func (v *Validator) Valid() bool { return len(v.fields) == 0 }

// Err returns nil when valid, otherwise a 422 VALIDATION_FAILED error.
func (v *Validator) Err() error {
	if v.Valid() {
		return nil
	}
	return Validation(v.fields)
}

func IsEmail(s string) bool {
	if len(s) > 254 {
		return false
	}
	a, err := mail.ParseAddress(s)
	return err == nil && a.Address == s && strings.Contains(s, ".")
}

// StrongPassword: ≥ 8 chars, ≥ 1 letter and ≥ 1 digit, ≤ 72 bytes (bcrypt limit).
func StrongPassword(p string) bool {
	if len(p) < 8 || len(p) > 72 {
		return false
	}
	var letter, digit bool
	for _, r := range p {
		switch {
		case unicode.IsLetter(r):
			letter = true
		case unicode.IsDigit(r):
			digit = true
		}
	}
	return letter && digit
}

var clockRe = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)

func IsClock(s string) bool { return clockRe.MatchString(s) }

func ParseDate(s string) (time.Time, bool) {
	t, err := time.Parse("2006-01-02", s)
	return t, err == nil
}

// CleanText trims, collapses control characters and caps length (input sanitisation for free text).
func CleanText(s string, max int) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) && r != '\n' {
			return -1
		}
		return r
	}, strings.TrimSpace(s))
	if r := []rune(s); len(r) > max {
		s = string(r[:max])
	}
	return s
}

// CleanTokens lower-cases, trims, de-duplicates and drops empty strings.
func CleanTokens(in []string, maxLen, maxItems int) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(in))
	for _, s := range in {
		s = strings.ToLower(CleanText(s, maxLen))
		if s == "" || seen[s] {
			continue
		}
		seen[s] = true
		out = append(out, s)
		if len(out) == maxItems {
			break
		}
	}
	return out
}
