package households

import (
	"bytes"
	"strings"
	"testing"
)

func TestInviteCodes(t *testing.T) {
	seen := map[string]bool{}
	for range 200 {
		c, err := newCode()
		if err != nil {
			t.Fatal(err)
		}
		if len(c) != 11 || c[5] != '-' || strings.ContainsAny(c, "01IO") {
			t.Fatalf("bad code %q", c)
		}
		if seen[c] {
			t.Fatalf("duplicate %q", c)
		}
		seen[c] = true
		if !bytes.Equal(hashCode(c), hashCode(" "+strings.ToLower(strings.ReplaceAll(c, "-", ""))+" ")) {
			t.Fatalf("normalisation differs for %q", c)
		}
	}
}

func TestDefaultDisplayName(t *testing.T) {
	for in, want := range map[string]string{"Ada Lovelace": "Ada", "": "Member", "  Tolu ": "Tolu"} {
		if got := defaultDisplayName(in); got != want {
			t.Fatalf("%q: got %q", in, got)
		}
	}
}
