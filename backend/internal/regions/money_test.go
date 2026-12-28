package regions

import "testing"

func TestParseAndFormatMinor(t *testing.T) {
	ok := []struct {
		in    string
		minor int
		want  int64
	}{{"1234.5", 2, 123450}, {"0.01", 2, 1}, {"12", 2, 1200}, {"-3.25", 2, -325}, {"7", 0, 7}, {"1.234", 3, 1234}}
	for _, c := range ok {
		got, err := ParseMinor(c.in, c.minor)
		if err != nil || got != c.want {
			t.Errorf("ParseMinor(%q,%d) = %d, %v; want %d", c.in, c.minor, got, err, c.want)
		}
	}
	for _, bad := range []string{"", "1.234", "abc", "1e3", ".5", "1.2.3"} {
		if _, err := ParseMinor(bad, 2); err == nil {
			t.Errorf("ParseMinor(%q) should fail", bad)
		}
	}
	fmts := []struct {
		amount int64
		minor  int
		want   string
	}{{123450, 2, "1234.50"}, {1, 2, "0.01"}, {-325, 2, "-3.25"}, {7, 0, "7"}, {5, 3, "0.005"}}
	for _, c := range fmts {
		if got := FormatMinor(c.amount, c.minor); got != c.want {
			t.Errorf("FormatMinor(%d,%d) = %q; want %q", c.amount, c.minor, got, c.want)
		}
	}
}
