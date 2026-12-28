package email

import (
	"fmt"
	"html/template"
	"strings"
	"time"
)

// ---- Account ----

func VerifyEmail(name, code string, ttl time.Duration) Email {
	return Email{Subject: "Verify your NutriQ email", Preheader: "Your code is inside. It works for a short time.",
		Sticker: "rodo", Tint: yolk, Title: "Verify your email",
		Intro: []string{"Hi " + greet(name) + ", type this code in the app to finish setting up your account."},
		Code:  code, Note: fmt.Sprintf("The code expires in %d minutes. If you did not sign up for NutriQ, you can ignore this email.", int(ttl.Minutes()))}
}

func Welcome(name string) Email {
	return Email{Subject: "Welcome to NutriQ", Preheader: "Three things to try first.",
		Sticker: "rodo", Tint: yolk, Title: "Welcome, " + greet(name),
		Intro: []string{"Your account is ready. NutriQ plans meals from food you know, around your goals, allergies and budget."},
		Sections: []Section{
			{"Tell us about you", "Add your allergies and the foods you like, so every plan fits."},
			{"Make your first plan", "Pick how many days you want and NutriQ fills them in."},
			{"Choose your reminders", "Say how long before each meal you want to hear from us."},
		},
		Button: "Open NutriQ", ButtonURL: inApp("")}
}

// SignIn describes a new sign-in. Unknown details stay empty and are left out.
type SignIn struct{ Method, Device, IP, Time string }

func LoginAlert(name string, s SignIn) Email {
	return Email{Subject: "New sign-in to your NutriQ account", Preheader: "If this was you, there is nothing to do.",
		Sticker: "padlock", Tint: sky, Title: "You signed in to NutriQ",
		Intro:   []string{"Hi " + greet(name) + ", someone just signed in to your account."},
		Rows:    []Row{{"Signed in with", s.Method}, {"Device", s.Device}, {"IP address", s.IP}, {"Time", s.Time}},
		Warning: "Was this not you? Reset your password now. That signs out every phone.",
		Button:  "Reset my password", ButtonURL: inApp("secure-account"),
		Note: "If this was you, there is nothing to do."}
}

// ResetPassword carries the reset link and the same token to paste, for people who read email on another device.
func ResetPassword(name, link, token string, ttl time.Duration) Email {
	return Email{Subject: "Reset your NutriQ password", Preheader: "The link works once.",
		Sticker: "key", Tint: sky, Title: "Choose a new password",
		Intro:  []string{"Hi " + greet(name) + ", open this link on your phone to choose a new password."},
		Button: "Choose a new password", ButtonURL: template.URL(link),
		PasteLabel: "Or paste this reset code into the app:", Paste: token,
		Note: fmt.Sprintf("It expires in %d minutes and works once. If you did not ask for this, ignore this email. Your password has not changed.", int(ttl.Minutes()))}
}

// AdminResetPassword is the same for someone who asked on the admin dashboard, which has nowhere to paste a code.
func AdminResetPassword(name, link string, ttl time.Duration) Email {
	e := ResetPassword(name, link, "", ttl)
	e.Subject, e.PasteLabel = "Reset your NutriQ Admin password", ""
	e.Intro = []string{"Hi " + greet(name) + ", open this link to choose a new password for the NutriQ dashboard. If you also use the app, its password changes too."}
	return e
}

// StaffInvite carries a temporary password, which only works together with a code sent to the same address.
func StaffInvite(name, inviter, role, address, password, dashboard string, expires time.Time) Email {
	return Email{Subject: "You are invited to NutriQ Admin", Preheader: "Your temporary password is inside.",
		Sticker: "key", Tint: yolk, Title: "Join the NutriQ team",
		Intro: []string{"Hi " + greet(name) + ", " + inviter + " invited you to the NutriQ admin dashboard.",
			"Sign in with the email and temporary password below. We will then email you a 6-digit code and ask you to choose your own password."},
		Rows:   []Row{{"Email", address}, {"Role", role}, {"Works until", expires.UTC().Format("2 January 2006, 15:04 MST")}},
		Button: "Open the dashboard", ButtonURL: template.URL(dashboard),
		PasteLabel: "Your temporary password:", Paste: password,
		Note: "Do not forward this email. If you were not expecting it, you can ignore it."}
}

// StaffAccess tells someone who already has an account that it now opens the dashboard.
func StaffAccess(name, inviter, role, dashboard string) Email {
	return Email{Subject: "You can now open NutriQ Admin", Preheader: "Sign in with your usual password.",
		Sticker: "key", Tint: yolk, Title: "Join the NutriQ team",
		Intro:  []string{"Hi " + greet(name) + ", " + inviter + " gave your account access to the NutriQ admin dashboard. Sign in with the same email and password as in the app."},
		Rows:   []Row{{"Role", role}},
		Button: "Open the dashboard", ButtonURL: template.URL(dashboard),
		Note: "Do you use Google to sign in? Choose “Forgot password” on the dashboard first to set a password."}
}

func FirstPassword(name, code string, ttl time.Duration) Email {
	return Email{Subject: "Your NutriQ Admin code", Preheader: "Use it to choose your own password.",
		Sticker: "padlock", Tint: sky, Title: "Choose your own password",
		Intro:   []string{"Hi " + greet(name) + ", type this code in the dashboard to replace your temporary password."},
		Code:    code,
		Warning: "Never share this code. NutriQ will not ask you for it.",
		Note:    fmt.Sprintf("The code expires in %d minutes. If you did not just sign in, tell the person who invited you.", int(ttl.Minutes()))}
}

func PasswordChanged(name string) Email {
	return Email{Subject: "Your NutriQ password was changed", Preheader: "Your other devices were signed out.",
		Sticker: "padlock", Tint: leaf, Title: "Your password was changed",
		Intro:   []string{"Hi " + greet(name) + ", your NutriQ password was just changed. For your safety, your other devices were signed out."},
		Warning: "Was this not you? Reset your password now to take your account back.",
		Button:  "Reset my password", ButtonURL: inApp("secure-account")}
}

func DataExported(name string) Email {
	return Email{Subject: "Your NutriQ data was downloaded", Preheader: "Keep the file somewhere safe.",
		Sticker: "folder", Tint: lilac, Title: "Your data was downloaded",
		Intro:   []string{"Hi " + greet(name) + ", a copy of your NutriQ data was just downloaded in the app. It includes health details, so keep the file somewhere safe."},
		Warning: "Was this not you? Reset your password now. That signs out every phone.",
		Button:  "Reset my password", ButtonURL: inApp("secure-account")}
}

func AccountPaused(name string) Email {
	return Email{Subject: "Your NutriQ account is paused", Preheader: "Sign in any time to come back.",
		Sticker: "rodo-asleep", Tint: lilac, Title: "Your account is paused",
		Intro: []string{"Hi " + greet(name) + ", you are signed out everywhere, and your plans and logs are kept.",
			"To come back, sign in as usual. Everything will be where you left it."},
		Note: "Pausing does not cancel a subscription. Cancel it in the App Store or Google Play."}
}

func AccountReactivated(name string) Email {
	return Email{Subject: "Welcome back to NutriQ", Preheader: "Your account is active again.",
		Sticker: "rodo", Tint: leaf, Title: "Good to have you back",
		Intro:  []string{"Hi " + greet(name) + ", your account is active again, with your plans and logs as you left them."},
		Button: "Open NutriQ", ButtonURL: inApp(""),
		Note: "If this was not you, reset your password in the app."}
}

func AccountDeleted(name string) Email {
	return Email{Subject: "Your NutriQ account was deleted", Preheader: "Your data is gone from our servers.",
		Sticker: "rodo-asleep", Tint: peach, Title: "Your account was deleted",
		Intro: []string{"Hi " + greet(name) + ", your account is gone, along with your profile, plans, logs and chats. This cannot be undone.",
			"Thank you for cooking with us. You can make a new account at any time."},
		Note: "Deleting an account does not cancel a subscription. Cancel it in the App Store or Google Play."}
}

// ---- Subscription ----

func TrialStarted(name string, ends *time.Time) Email {
	return Email{Subject: "Your NutriQ trial has started", Preheader: "Everything is open to you.",
		Sticker: "star", Tint: yolk, Title: "Your free trial has started",
		Intro: []string{"Hi " + greet(name) + ", every NutriQ feature on your plan is now open. Cancel before the trial ends and you will not be charged."},
		Rows:  []Row{{"Trial ends", date(ends)}}, Button: "Open NutriQ", ButtonURL: inApp("")}
}

func TrialEnding(name string, ends *time.Time) Email {
	return Email{Subject: "Your NutriQ trial ends soon", Preheader: "Keep your plan or cancel, it is up to you.",
		Sticker: "clock", Tint: yolk, Title: "Your trial ends soon",
		Intro: []string{"Hi " + greet(name) + ", to keep your plan you do not need to do anything. To stop, cancel at least a day before it ends."},
		Rows:  []Row{{"Trial ends", date(ends)}}, Button: "See my plan", ButtonURL: inApp("subscriptions/manage")}
}

func SubscriptionStarted(name, plan string, renews *time.Time) Email {
	return Email{Subject: "Your NutriQ subscription is active", Preheader: "Thank you for supporting NutriQ.",
		Sticker: "star", Tint: leaf, Title: "You are subscribed",
		Intro: []string{"Hi " + greet(name) + ", thank you. Your subscription is active on every device you sign in to."},
		Rows:  []Row{{"Plan", plan}, {"Renews", date(renews)}}, Button: "See my plan", ButtonURL: inApp("subscriptions/manage"),
		Note: "Your receipt comes from the App Store or Google Play."}
}

func SubscriptionRenewed(name, plan string, renews *time.Time) Email {
	return Email{Subject: "Your NutriQ subscription renewed", Preheader: "Nothing to do.",
		Sticker: "check", Tint: leaf, Title: "Your subscription renewed",
		Intro: []string{"Hi " + greet(name) + ", your subscription continues. There is nothing to do."},
		Rows:  []Row{{"Plan", plan}, {"Next renewal", date(renews)}}, Button: "See my plan", ButtonURL: inApp("subscriptions/manage"),
		Note: "Your receipt comes from the App Store or Google Play."}
}

func PaymentFailed(name, plan string) Email {
	return Email{Subject: "We could not renew your NutriQ subscription", Preheader: "Check your payment method.",
		Sticker: "alert", Tint: peach, Title: "Your payment did not go through",
		Intro: []string{"Hi " + greet(name) + ", the store could not take your payment. Update your payment method in the App Store or Google Play to keep your plan."},
		Rows:  []Row{{"Plan", plan}}, Button: "Fix it in the app", ButtonURL: inApp("subscriptions/manage"),
		Note: "NutriQ never asks for your card details by email."}
}

func SubscriptionCancelled(name, plan string, ends *time.Time) Email {
	return Email{Subject: "Your NutriQ subscription is cancelled", Preheader: "You will not be charged again.",
		Sticker: "calendar", Tint: lilac, Title: "Your subscription is cancelled",
		Intro: []string{"Hi " + greet(name) + ", you will not be charged again. Your plan keeps working until it ends."},
		Rows:  []Row{{"Plan", plan}, {"Works until", date(ends)}}, Button: "Change my mind", ButtonURL: inApp("subscriptions/manage")}
}

func SubscriptionEnded(name string) Email {
	return Email{Subject: "Your NutriQ subscription has ended", Preheader: "Your plans and logs are still here.",
		Sticker: "rodo-asleep", Tint: lilac, Title: "Your subscription has ended",
		Intro:  []string{"Hi " + greet(name) + ", you are now on the free plan. Your meal plans and logs are still here."},
		Button: "See plans", ButtonURL: inApp("subscriptions/paywall")}
}

// ---- Support ----

func SupportReceived(name, message string) Email {
	return Email{Subject: "We got your message", Preheader: "Thank you for writing to NutriQ.",
		Sticker: "chat", Tint: sky, Title: "We got your message",
		Intro:    []string{"Hi " + greet(name) + ", thank you for writing. We read every message and will answer you here by email."},
		Sections: []Section{{"You wrote", message}}, Button: "See my messages", ButtonURL: inApp("feedback")}
}

func SupportReply(name, message, reply string) Email {
	return Email{Subject: "A reply from NutriQ support", Preheader: "We looked into your message.",
		Sticker: "chat", Tint: leaf, Title: "We have an answer for you",
		Intro:    []string{"Hi " + greet(name) + ", we looked into your message."},
		Sections: []Section{{"Our reply", reply}, {"You wrote", message}},
		Button:   "Write back", ButtonURL: inApp("feedback")}
}

// ---- Notifications. shortcut: designed but not sent yet, add a trigger (and an email setting) for each. ----

func PlanReady(name string, days int) Email {
	return Email{Subject: "Your meal plan is ready", Preheader: "Look through it before you shop.",
		Sticker: "plate", Tint: leaf, Title: "Your meal plan is ready",
		Intro:  []string{fmt.Sprintf("Hi %s, your %d-day plan is waiting. Look through it and swap anything you do not fancy.", greet(name), days)},
		Button: "See my plan", ButtonURL: inApp("plan")}
}

// Week is what a person logged in the last seven days.
type Week struct {
	MealsLogged, MealsPlanned int
	AverageKcal, WaterGoals   int
}

func WeeklySummary(name string, w Week, unsubscribe string) Email {
	return Email{Subject: "Your week with NutriQ", Preheader: "Meals, calories and water at a glance.",
		Sticker: "chart", Tint: sky, Title: "Your week, " + greet(name),
		Rows: []Row{{"Meals logged", fmt.Sprintf("%d of %d", w.MealsLogged, w.MealsPlanned)},
			{"Average a day", fmt.Sprintf("%d kcal", w.AverageKcal)}, {"Days you met your water goal", fmt.Sprintf("%d of 7", w.WaterGoals)}},
		Button: "See my progress", ButtonURL: inApp("progress"), Unsubscribe: template.URL(unsubscribe)}
}

func HouseholdInvite(from, household, code string) Email {
	return Email{Subject: "You are invited to a NutriQ household", Preheader: "Plan and check food together.",
		Sticker: "pot", Tint: peach, Title: "Cook together on NutriQ",
		Intro: []string{from + " invited you to join " + household + ". You will be able to check foods for everyone at home."},
		Code:  code, Button: "Join the household", ButtonURL: inApp("household"),
		Note: "Type the code in the app under Household. If you do not know this person, ignore this email."}
}

func HouseholdJoined(name, member, household string) Email {
	return Email{Subject: "Someone joined your household", Preheader: "Your household has a new member.",
		Sticker: "pot", Tint: peach, Title: member + " joined " + household,
		Intro:  []string{"Hi " + greet(name) + ", you can now check foods for them too."},
		Button: "See my household", ButtonURL: inApp("household")}
}

// ---- News. Only for people who asked for it: unsubscribe is required. shortcut: only Newsletter is sent, see above. ----

// UnsubscribeURL opens the page that turns newsletters off (cloudflare/public/unsubscribe.html). The part after # is not
// sent to the server until the person presses the button, so a mail scanner that opens links unsubscribes nobody.
func UnsubscribeURL(token string) string { return host + "/unsubscribe#" + token }

// Newsletter is written by staff in the dashboard (internal/messages). A blank line in intro starts a new paragraph, and
// screen is what the button opens in the app.
func Newsletter(subject, title, intro string, stories []Section, screen, unsubscribe string) Email {
	var paragraphs []string
	for _, p := range strings.Split(intro, "\n\n") {
		if p = strings.TrimSpace(p); p != "" {
			paragraphs = append(paragraphs, p)
		}
	}
	preheader := []rune(strings.Join(strings.Fields(intro), " "))
	return Email{Subject: subject, Preheader: string(preheader[:min(len(preheader), 140)]), Sticker: "rice", Tint: yolk, Title: title,
		Intro: paragraphs, Sections: stories, Button: "Open NutriQ", ButtonURL: inApp(screen), Unsubscribe: template.URL(unsubscribe)}
}

func ProductUpdate(title, intro string, changes []Section, unsubscribe string) Email {
	return Email{Subject: "New in NutriQ: " + title, Preheader: intro, Sticker: "star", Tint: lilac, Title: title,
		Intro: []string{intro}, Sections: changes, Button: "Try it", ButtonURL: inApp(""), Unsubscribe: template.URL(unsubscribe)}
}

func MissYou(name, unsubscribe string) Email {
	return Email{Subject: "Your next plan is a tap away", Preheader: "Pick up where you stopped.",
		Sticker: "rodo-asleep", Tint: peach, Title: "It has been a while, " + greet(name),
		Intro:  []string{"Your profile and plans are still here. A new week is a good time to start a fresh one."},
		Button: "Make a plan", ButtonURL: inApp("plan/generate"), Unsubscribe: template.URL(unsubscribe)}
}
