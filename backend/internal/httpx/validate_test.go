package httpx

import "testing"

func TestStrongPassword(t *testing.T) {
	cases := map[string]bool{"password1": true, "short1": false, "allletters": false, "12345678": false, "": false}
	for p, want := range cases {
		if got := StrongPassword(p); got != want {
			t.Errorf("%q: got %v want %v", p, got, want)
		}
	}
}

func TestIsEmail(t *testing.T) {
	for s, want := range map[string]bool{"a@b.co": true, "Ada <a@b.co>": false, "nope": false, "a@b": false} {
		if IsEmail(s) != want {
			t.Errorf("%q", s)
		}
	}
}

func TestIsClock(t *testing.T) {
	for s, want := range map[string]bool{"00:00": true, "23:59": true, "24:00": false, "7:30": false, "12:60": false} {
		if IsClock(s) != want {
			t.Errorf("%q", s)
		}
	}
}

func TestCleanTokens(t *testing.T) {
	got := CleanTokens([]string{" Beans", "beans", "", "PORK\x00"}, 40, 10)
	if len(got) != 2 || got[0] != "beans" || got[1] != "pork" {
		t.Fatalf("%v", got)
	}
}
