// Package productanalytics ingests and reports product usage events (Phase 11). It is business analytics only and
// is kept apart from health records: events are keyed by a pseudonymous subject id, carry only allow-listed
// properties, and can never hold health, diet, allergy, weight, intake or free-text values.
// See docs/product-analytics.md and docs/data-governance.md.
package productanalytics

import (
	"fmt"
	"regexp"
	"slices"
)

// Events is the closed list of event names. Adding one is a code change, reviewed for privacy.
var Events = []string{
	// Lifecycle
	"app_opened", "app_left", "screen_viewed", "signup_completed", "onboarding_started", "onboarding_step_completed",
	"onboarding_completed",
	// Core usage (no food, nutrient or amount details)
	"meal_plan_generated", "meal_logged", "water_logged", "food_searched", "food_viewed", "assistant_message_sent",
	"progress_viewed", "notification_opened", "region_changed",
	// Subscriptions (Phase 12)
	"paywall_viewed", "paywall_dismissed", "subscription_plan_selected", "purchase_started", "purchase_cancelled",
	"purchase_failed", "purchase_pending", "purchase_completed", "purchase_restored", "subscription_activated",
	"subscription_expired", "subscription_management_opened",
}

type propKind int

const (
	kindToken propKind = iota // short identifier: letters, digits, _ . : -
	kindBool
	kindInt
)

type propSpec struct {
	kind     propKind
	min, max int // for kindInt
}

// Properties is the closed list of property keys any event may carry.
var Properties = map[string]propSpec{
	"screen":           {kind: kindToken},
	"source":           {kind: kindToken},
	"trigger":          {kind: kindToken},
	"method":           {kind: kindToken},
	"period":           {kind: kindToken},
	"category":         {kind: kindToken},
	"country":          {kind: kindToken},
	"plan_code":        {kind: kindToken},
	"tier":             {kind: kindToken},
	"billing_interval": {kind: kindToken},
	"platform":         {kind: kindToken},
	"error_code":       {kind: kindToken},
	"step":             {kind: kindInt, min: 0, max: 50},
	"has_trial":        {kind: kindBool},
	"has_results":      {kind: kindBool},
}

// Tokens may not contain spaces, so free text (a search query, a food name, a note) cannot be smuggled in.
var reToken = regexp.MustCompile(`^[A-Za-z0-9_.:\-]{1,64}$`)

// ValidateEvent checks the name and every property. It returns the cleaned properties or a reason.
func ValidateEvent(name string, props map[string]any) (map[string]any, error) {
	if !slices.Contains(Events, name) {
		return nil, fmt.Errorf("unknown event %q", name)
	}
	if len(props) > 10 {
		return nil, fmt.Errorf("too many properties")
	}
	out := make(map[string]any, len(props))
	for k, v := range props {
		spec, ok := Properties[k]
		if !ok {
			return nil, fmt.Errorf("property %q is not allowed", k)
		}
		switch spec.kind {
		case kindToken:
			s, ok := v.(string)
			if !ok || !reToken.MatchString(s) {
				return nil, fmt.Errorf("property %q must be a short identifier", k)
			}
			out[k] = s
		case kindBool:
			b, ok := v.(bool)
			if !ok {
				return nil, fmt.Errorf("property %q must be a boolean", k)
			}
			out[k] = b
		case kindInt:
			f, ok := v.(float64)
			if !ok || f != float64(int(f)) || int(f) < spec.min || int(f) > spec.max {
				return nil, fmt.Errorf("property %q must be a whole number between %d and %d", k, spec.min, spec.max)
			}
			out[k] = int(f)
		}
	}
	return out, nil
}
