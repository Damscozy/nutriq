package regions

import (
	"errors"
	"strconv"
	"strings"
)

// Money is stored as integer minor units plus an ISO 4217 code; minor_unit comes from the currencies table.
// These helpers convert between a decimal string and minor units without going through float64.

var ErrInvalidAmount = errors.New("invalid amount")

// ParseMinor converts a decimal string ("1234.5") to minor units (123450 for minor_unit 2). It rejects more
// decimal places than the currency allows rather than rounding.
func ParseMinor(s string, minorUnit int) (int64, error) {
	s = strings.TrimSpace(s)
	neg := strings.HasPrefix(s, "-")
	s = strings.TrimPrefix(s, "-")
	whole, frac, _ := strings.Cut(s, ".")
	if whole == "" || len(frac) > minorUnit || strings.ContainsAny(whole+frac, "+-eE ") {
		return 0, ErrInvalidAmount
	}
	frac += strings.Repeat("0", minorUnit-len(frac))
	n, err := strconv.ParseInt(whole+frac, 10, 64)
	if err != nil {
		return 0, ErrInvalidAmount
	}
	if neg {
		n = -n
	}
	return n, nil
}

// FormatMinor renders minor units as a plain decimal string ("1234.50"). Display formatting (symbols, grouping)
// is the client's job, using the user's locale.
func FormatMinor(amount int64, minorUnit int) string {
	neg := amount < 0
	if neg {
		amount = -amount
	}
	s := strconv.FormatInt(amount, 10)
	if minorUnit > 0 {
		if len(s) <= minorUnit {
			s = strings.Repeat("0", minorUnit-len(s)+1) + s
		}
		s = s[:len(s)-minorUnit] + "." + s[len(s)-minorUnit:]
	}
	if neg {
		s = "-" + s
	}
	return s
}
