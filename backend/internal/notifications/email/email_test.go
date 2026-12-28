package email

import (
	"context"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/nutriq/backend/internal/notifications/mailer"
)

func samples() map[string]Email {
	const long = "Check rice, beans and yam prices before you shop, and swap one meal if the total is over budget."
	soon := time.Date(2027, 1, 24, 9, 0, 0, 0, time.UTC)
	stop := "https://example.com/unsubscribe"
	return map[string]Email{
		"01-verify-email": VerifyEmail("Ada", "481920", 15*time.Minute), "02-welcome": Welcome("Ada"),
		"03-login-alert":      LoginAlert("Ada", SignIn{"Email and password", "Pixel 9, Android 16", "203.0.113.7", "27 December 2026, 10:23 WAT"}),
		"04-reset-password":   ResetPassword("Ada", openURL+"reset-password?token=abc", "abc", 30*time.Minute),
		"05-password-changed": PasswordChanged("Ada"), "06-data-exported": DataExported("Ada"),
		"07-account-paused": AccountPaused("Ada"), "08-account-reactivated": AccountReactivated("Ada"), "09-account-deleted": AccountDeleted("Ada"),
		"10-trial-started": TrialStarted("Ada", &soon), "11-trial-ending": TrialEnding("Ada", &soon),
		"12-subscription-started": SubscriptionStarted("Ada", "Plus", &soon), "13-subscription-renewed": SubscriptionRenewed("Ada", "Plus", &soon),
		"14-payment-failed": PaymentFailed("Ada", "Plus"), "15-subscription-cancelled": SubscriptionCancelled("Ada", "Plus", &soon),
		"16-subscription-ended": SubscriptionEnded("Ada"),
		"17-support-received":   SupportReceived("Ada", "My lunch reminder came late."),
		"18-support-reply":      SupportReply("Ada", "My lunch reminder came late.", "Thank you for telling us. Turn on exact alarms in Notifications and it will come on time."),
		"19-plan-ready":         PlanReady("Ada", 7), "20-weekly-summary": WeeklySummary("Ada", Week{17, 21, 1980, 5}, stop),
		"21-household-invite": HouseholdInvite("Ada", "Obi family", "KX7P2M"), "22-household-joined": HouseholdJoined("Ada", "Tobi", "Obi family"),
		"23-newsletter":     Newsletter("Eat well in January", "Eat well in January", "Three ideas for the new year.", []Section{{"Shop once a week", long}, {"Cook beans in bulk", long}}, "", stop),
		"24-product-update": ProductUpdate("Reminders before meals", "Choose how long before each meal you hear from us.", []Section{{"How it works", long}}, stop),
		"25-miss-you":       MissYou("Ada", stop),
		"26-staff-invite":   StaffInvite("Ada", "Tobi Ade", "Admin", "ada@example.com", "Abcd-2345-efgh", host+"/admin/", soon),
		"27-staff-access":   StaffAccess("Ada", "Tobi Ade", "Analyst", host+"/admin/"), "28-first-password": FirstPassword("Ada", "481920", 15*time.Minute),
		"29-admin-reset-password": AdminResetPassword("Ada", host+"/admin/#/reset-password?token=abc", 30*time.Minute),
	}
}

// Every email must render, name a picture that exists and carry its text version. EMAIL_PREVIEW_DIR also writes
// the pages to disk, to look at them.
func TestEveryEmailRenders(t *testing.T) {
	for name, e := range samples() {
		m := e.To("ada@example.com")
		if m.Subject == "" || m.Preheader == "" || m.HTML == "" || !strings.HasPrefix(m.Body, e.Title) {
			t.Errorf("%s: incomplete message", name)
		}
		if strings.Contains(m.HTML, "ZgotmplZ") {
			t.Errorf("%s: a value was blocked by the template", name)
		}
		if _, err := os.Stat(filepath.Join("../../../cloudflare/public/email", e.Sticker+".png")); err != nil {
			t.Errorf("%s: %v", name, err)
		}
		if dir := os.Getenv("EMAIL_PREVIEW_DIR"); dir != "" {
			if err := os.WriteFile(filepath.Join(dir, name+".html"), []byte(m.HTML), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
}

// Sends every sample through Ensend, for `make email-samples`. Skipped in normal test runs.
func TestSendSamples(t *testing.T) {
	to := os.Getenv("EMAIL_SAMPLES_TO")
	if to == "" {
		t.Skip("EMAIL_SAMPLES_TO is not set")
	}
	ensend := mailer.Ensend{APIKey: os.Getenv("ENSEND_API_KEY"), From: os.Getenv("MAIL_FROM"), BaseURL: os.Getenv("ENSEND_BASE_URL")}
	all := samples()
	for _, name := range slices.Sorted(maps.Keys(all)) {
		m := all[name].To(to)
		m.Subject = "[Sample " + name[:2] + "] " + m.Subject
		if err := ensend.Send(context.Background(), m); err != nil {
			t.Fatalf("%s was not sent, and neither were the ones after it: %v", name, err)
		}
		t.Log("accepted by Ensend:", name)
	}
}

func TestUserTextIsEscapedAndEmptyRowsAreDropped(t *testing.T) {
	m := LoginAlert(`<b>Ada</b>`, SignIn{Method: "Google"}).To("ada@example.com")
	if strings.Contains(m.HTML, "<b>Ada</b>") {
		t.Fatal("name was not escaped")
	}
	if strings.Contains(m.HTML, "IP address") || strings.Contains(m.Body, "IP address") {
		t.Fatal("a row without a value was drawn")
	}
}

func TestGreetLeavesOutLinks(t *testing.T) {
	for name, want := range map[string]string{"Ada": "Ada", "J.R.": "J.R.", "Chi-Chi": "Chi-Chi", "Ọlá": "Ọlá", "O'Neil": "O'Neil",
		"evil.example": "there", "https://x": "there", "evil.example/win": "there", "me@evil": "there"} {
		if got := greet(name); got != want {
			t.Errorf("greet(%q) = %q, want %q", name, got, want)
		}
	}
}
