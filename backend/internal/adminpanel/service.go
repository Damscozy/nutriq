// Package adminpanel is what the admin dashboard needs beyond the admin endpoints of the other modules: who is signed
// in, an overview, people, plans, revenue, price changes and one audit list. See docs/admin-dashboard.md.
package adminpanel

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/auth"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/subscriptions"
)

// StaffRoles may open the dashboard. Each section checks its own roles again on the server.
var StaffRoles = []string{"admin", "nutrition_data_manager", "analyst"}

var allRoles = append([]string{"user"}, StaffRoles...)

// Setup tells the dashboard which optional services this server has, never their values.
type Setup struct {
	Environment       string `json:"environment"`
	AI                bool   `json:"ai"`
	PurchaseSync      bool   `json:"purchase_sync"`
	PurchaseWebhook   bool   `json:"purchase_webhook"`
	Pricing           bool   `json:"pricing"`
	AcceptsSandbox    bool   `json:"accepts_sandbox"`
	RevenueCatProject string `json:"revenuecat_project"`
}

type Service struct {
	Q    *db.Queries
	Tx   database.TxRunner
	Subs *subscriptions.Service
	Auth *auth.Service
	// AdminURL is the dashboard's own address, for emails to staff.
	AdminURL string
	Store    Pricer // nil when REVENUECAT_V2_API_KEY is not set
	Setup    Setup
	Now      func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC()
	}
	return time.Now().UTC()
}

type change struct {
	From any `json:"from"`
	To   any `json:"to"`
}

func track[T comparable](changes map[string]change, field string, dst *T, p *T) {
	if p != nil && *p != *dst {
		changes[field] = change{From: *dst, To: *p}
		*dst = *p
	}
}

func audit(ctx context.Context, q *db.Queries, entity, key, action string, actor *uuid.UUID, changes any) error {
	b, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	return q.InsertAdminAudit(ctx, db.InsertAdminAuditParams{Entity: entity, EntityKey: key, Action: action, ActorUserID: actor, Changes: b})
}

func conflict(msg string) *httpx.Error {
	return httpx.NewError(http.StatusConflict, httpx.CodeConflict, msg)
}

func found[T any](v T, err error) (T, error) {
	if database.IsNotFound(err) {
		return v, httpx.ErrNotFound
	}
	return v, err
}

// ---------- who am I ----------

type Me struct {
	ID       uuid.UUID `json:"id"`
	Email    string    `json:"email"`
	FullName string    `json:"full_name"`
	Role     string    `json:"role"`
	Setup    Setup     `json:"setup"`
}

func (s *Service) Me(ctx context.Context, uid uuid.UUID) (Me, error) {
	u, err := s.Q.GetUserByID(ctx, uid)
	return Me{ID: u.ID, Email: u.Email, FullName: u.FullName, Role: u.Role, Setup: s.Setup}, err
}

// ---------- overview ----------

type DayCount struct {
	Day   string `json:"day"`
	Value int64  `json:"value"`
}

type SubscriberGroup struct {
	PlanCode    string `json:"plan_code"`
	Tier        string `json:"tier"`
	Status      string `json:"status"`
	Environment string `json:"environment"`
	IsTrial     bool   `json:"is_trial"`
	Users       int64  `json:"users"`
}

type WebhookCount struct {
	Status string    `json:"status"`
	Events int64     `json:"events"`
	LastAt time.Time `json:"last_at"`
}

type Overview struct {
	Users struct {
		Total         int64 `json:"total"`
		Last7Days     int64 `json:"last_7_days"`
		Previous7Days int64 `json:"previous_7_days"`
		Onboarded     int64 `json:"onboarded"`
		Suspended     int64 `json:"suspended"`
	} `json:"users"`
	Signups      []DayCount        `json:"signups"`
	Subscribers  []SubscriberGroup `json:"subscribers"`
	OpenFeedback int64             `json:"open_feedback"`
	Webhooks     []WebhookCount    `json:"webhooks_30d"`
	OpenPrice    *PriceChange      `json:"open_price_change"`
}

func (s *Service) subscribers(ctx context.Context) ([]SubscriberGroup, error) {
	rows, err := s.Q.SubscriberBreakdown(ctx)
	out := make([]SubscriberGroup, 0, len(rows))
	for _, r := range rows {
		out = append(out, SubscriberGroup(r))
	}
	return out, err
}

func (s *Service) webhookCounts(ctx context.Context) ([]WebhookCount, error) {
	rows, err := s.Q.WebhookStatusCounts(ctx)
	out := make([]WebhookCount, 0, len(rows))
	for _, r := range rows {
		out = append(out, WebhookCount{Status: r.ProcessingStatus, Events: r.Events, LastAt: r.LastAt.UTC()})
	}
	return out, err
}

func (s *Service) Overview(ctx context.Context) (Overview, error) {
	var out Overview
	t, err := s.Q.AdminUserTotals(ctx)
	if err != nil {
		return out, err
	}
	out.Users.Total, out.Users.Last7Days, out.Users.Previous7Days, out.Users.Onboarded, out.Users.Suspended = t.Total, t.Last7Days, t.Previous7Days, t.Onboarded, t.Suspended
	days, err := s.Q.AdminSignupsByDay(ctx, 30)
	if err != nil {
		return out, err
	}
	out.Signups = make([]DayCount, 0, len(days))
	for _, d := range days {
		out.Signups = append(out.Signups, DayCount{Day: d.Day.Format(time.DateOnly), Value: d.Signups})
	}
	if out.Subscribers, err = s.subscribers(ctx); err != nil {
		return out, err
	}
	if out.OpenFeedback, err = s.Q.CountOpenFeedback(ctx); err != nil {
		return out, err
	}
	if out.Webhooks, err = s.webhookCounts(ctx); err != nil {
		return out, err
	}
	p, err := s.Q.OpenPriceChange(ctx)
	if err == nil {
		pc := priceChangeFromRow(p)
		out.OpenPrice = &pc
	} else if !database.IsNotFound(err) {
		return out, err
	}
	return out, nil
}

// ---------- people ----------

type Person struct {
	ID                 uuid.UUID `json:"id"`
	Email              string    `json:"email"`
	FullName           string    `json:"full_name"`
	Role               string    `json:"role"`
	Status             string    `json:"status"`
	EmailVerified      bool      `json:"email_verified"`
	AuthProvider       string    `json:"auth_provider"`
	Onboarded          bool      `json:"onboarded"`
	CountryCode        string    `json:"country_code"`
	Tier               string    `json:"tier"`
	SubscriptionStatus string    `json:"subscription_status"`
	CreatedAt          time.Time `json:"created_at"`
	// InviteExpiresAt is set until an invited person has chosen their own password.
	InviteExpiresAt *time.Time `json:"invite_expires_at"`
}

type PeopleFilter struct {
	Search, Role, Status *string
	Paid                 *bool
	Before               *time.Time
	BeforeID             *uuid.UUID
	Limit                int32
}

type People struct {
	Items        []Person   `json:"items"`
	NextBefore   *time.Time `json:"next_before"`
	NextBeforeID *uuid.UUID `json:"next_before_id"`
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// People lists accounts. It never returns health, diet or food data: support does not need it.
func (s *Service) People(ctx context.Context, f PeopleFilter) (People, error) {
	if f.Limit <= 0 {
		f.Limit = 50
	}
	if f.Search != nil {
		p := "%" + likeEscaper.Replace(strings.TrimSpace(*f.Search)) + "%"
		f.Search = &p
	}
	rows, err := s.Q.AdminListUsers(ctx, db.AdminListUsersParams{Search: f.Search, Role: f.Role, Status: f.Status, Paid: f.Paid,
		Before: f.Before, BeforeID: f.BeforeID, Lim: f.Limit + 1})
	if err != nil {
		return People{}, err
	}
	out := People{Items: []Person{}}
	for i, r := range rows {
		if i == int(f.Limit) {
			last := out.Items[i-1]
			out.NextBefore, out.NextBeforeID = &last.CreatedAt, &last.ID
			break
		}
		out.Items = append(out.Items, Person{ID: r.ID, Email: r.Email, FullName: r.FullName, Role: r.Role, Status: r.Status,
			EmailVerified: r.EmailVerified, AuthProvider: r.AuthProvider, Onboarded: r.OnboardingCompleted, CountryCode: r.CountryCode,
			Tier: r.Tier, SubscriptionStatus: r.SubscriptionStatus, CreatedAt: r.CreatedAt.UTC(), InviteExpiresAt: r.TempPasswordExpiresAt})
	}
	return out, nil
}

type Transaction struct {
	ID          uuid.UUID `json:"id"`
	UserID      uuid.UUID `json:"user_id"`
	Email       string    `json:"email"`
	ProductID   string    `json:"product_id"`
	Type        string    `json:"type"`
	Store       *string   `json:"store"`
	Environment *string   `json:"environment"`
	Currency    *string   `json:"currency"`
	AmountMinor *int64    `json:"amount_minor"`
	Status      string    `json:"status"`
	At          time.Time `json:"at"`
}

func (s *Service) transactions(ctx context.Context, uid *uuid.UUID, limit int32) ([]Transaction, error) {
	rows, err := s.Q.AdminRecentTransactions(ctx, db.AdminRecentTransactionsParams{UserID: uid, Lim: limit})
	out := make([]Transaction, 0, len(rows))
	for _, r := range rows {
		out = append(out, Transaction{ID: r.ID, UserID: r.UserID, Email: r.Email, ProductID: r.ProductID, Type: r.TransactionType, Store: r.Store,
			Environment: r.Environment, Currency: r.Currency, AmountMinor: r.AmountMinor, Status: r.Status, At: r.At.UTC()})
	}
	return out, err
}

type PersonDetail struct {
	ID              uuid.UUID                   `json:"id"`
	Email           string                      `json:"email"`
	FullName        string                      `json:"full_name"`
	Role            string                      `json:"role"`
	Status          string                      `json:"status"`
	EmailVerified   bool                        `json:"email_verified"`
	AuthProvider    string                      `json:"auth_provider"`
	Onboarded       bool                        `json:"onboarded"`
	CreatedAt       time.Time                   `json:"created_at"`
	LastSessionAt   *time.Time                  `json:"last_session_at"`
	InviteExpiresAt *time.Time                  `json:"invite_expires_at"`
	Subscription    subscriptions.Status        `json:"subscription"`
	History         []subscriptions.HistoryItem `json:"history"`
	Transactions    []Transaction               `json:"transactions"`
}

func (s *Service) Person(ctx context.Context, id uuid.UUID) (PersonDetail, error) {
	u, err := found(s.Q.GetUserByID(ctx, id))
	if err != nil {
		return PersonDetail{}, err
	}
	out := PersonDetail{ID: u.ID, Email: u.Email, FullName: u.FullName, Role: u.Role, Status: u.Status, EmailVerified: u.EmailVerified,
		AuthProvider: u.AuthProvider, Onboarded: u.OnboardingCompleted, CreatedAt: u.CreatedAt.UTC(), InviteExpiresAt: u.TempPasswordExpiresAt}
	if t, err := s.Q.LastSessionAt(ctx, id); err == nil {
		out.LastSessionAt = &t
	} else if !database.IsNotFound(err) {
		return out, err
	}
	if out.Subscription, err = s.Subs.Status(ctx, id); err != nil {
		return out, err
	}
	h, err := s.Subs.History(ctx, id, nil, 20)
	if err != nil {
		return out, err
	}
	out.History = h.Items
	out.Transactions, err = s.transactions(ctx, &id, 20)
	return out, err
}

type AccessInput struct {
	Role   *string `json:"role"`
	Status *string `json:"status"`
	Reason string  `json:"reason"`
}

// SetAccess changes someone's role or suspends them. Nobody can change their own access, so there is always an admin
// left. Suspending ends their sessions.
func (s *Service) SetAccess(ctx context.Context, actor, id uuid.UUID, in AccessInput) error {
	in.Reason = strings.TrimSpace(httpx.CleanText(in.Reason, 300))
	v := httpx.NewValidator()
	v.Check(in.Role != nil || in.Status != nil, "role", "send a role or a status")
	v.Check(in.Role == nil || slices.Contains(allRoles, *in.Role), "role", "must be user, admin, nutrition_data_manager or analyst")
	v.Check(in.Status == nil || *in.Status == "active" || *in.Status == "suspended", "status", "must be active or suspended")
	v.Check(len(in.Reason) >= 3, "reason", "is required")
	if err := v.Err(); err != nil {
		return err
	}
	if actor == id {
		return conflict("You cannot change your own access. Ask another admin.")
	}
	return s.staff(ctx, actor, func(q *db.Queries) error {
		u, err := found(q.GetUserByID(ctx, id))
		if err != nil {
			return err
		}
		changes := map[string]change{}
		role, status := u.Role, u.Status
		track(changes, "role", &role, in.Role)
		track(changes, "status", &status, in.Status)
		if len(changes) == 0 {
			return nil
		}
		if u.TempPasswordExpiresAt != nil && u.Role != "user" && role == "user" {
			return conflict("This person has an open invite. Cancel the invite instead.")
		}
		if status == "suspended" && role != "user" {
			return conflict("Remove this person's role before suspending them.")
		}
		if role != "user" && u.Role == "user" && !u.EmailVerified {
			return conflict("This person has not verified their email address yet. Send them an invite instead.")
		}
		if _, err := q.AdminUpdateUserAccess(ctx, db.AdminUpdateUserAccessParams{ID: id, Role: role, Status: status}); err != nil {
			return err
		}
		if status == "suspended" {
			if err := q.RevokeAllUserRefreshTokens(ctx, id); err != nil {
				return err
			}
		}
		return audit(ctx, q, "user", id.String(), "access_changed", &actor, map[string]any{"changes": changes, "reason": in.Reason})
	})
}

// SignOutEverywhere ends every session. A signed-in phone stops working within one access token lifetime.
func (s *Service) SignOutEverywhere(ctx context.Context, actor, id uuid.UUID) error {
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		if _, err := found(q.GetUserByID(ctx, id)); err != nil {
			return err
		}
		if err := q.RevokeAllUserRefreshTokens(ctx, id); err != nil {
			return err
		}
		return audit(ctx, q, "user", id.String(), "signed_out", &actor, map[string]any{})
	})
}

// SyncPerson reads the person's purchases from RevenueCat again, for "I paid but nothing happened".
func (s *Service) SyncPerson(ctx context.Context, actor, id uuid.UUID) (subscriptions.SyncResult, error) {
	if _, err := found(s.Q.GetUserByID(ctx, id)); err != nil {
		return subscriptions.SyncResult{}, err
	}
	out, err := s.Subs.Sync(ctx, id, "sync")
	if err != nil {
		return out, err
	}
	return out, audit(ctx, s.Q, "user", id.String(), "purchases_synced", &actor, map[string]any{"changed": out.Changed, "tier": out.Status.Tier})
}

// ---------- plans and plan features ----------

type Plan struct {
	Code             string  `json:"code"`
	Tier             string  `json:"tier"`
	Name             string  `json:"name"`
	BillingInterval  string  `json:"billing_interval"`
	IOSProductID     *string `json:"ios_product_id"`
	AndroidProductID *string `json:"android_product_id"`
	Recommended      bool    `json:"recommended"`
	SortOrder        int32   `json:"sort_order"`
	IsActive         bool    `json:"is_active"`
	Subscribers      int64   `json:"subscribers"`
}

type Grant struct {
	Granted    bool   `json:"granted"`
	DailyLimit *int32 `json:"daily_limit"`
}

type PlanFeature struct {
	Code        string `json:"code"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Available   bool   `json:"available"`
	// Metered features can carry a daily limit.
	Metered bool             `json:"metered"`
	Tiers   map[string]Grant `json:"tiers"`
}

type Tier struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

type Catalogue struct {
	Plans    []Plan        `json:"plans"`
	Tiers    []Tier        `json:"tiers"`
	Features []PlanFeature `json:"features"`
}

func (s *Service) Catalogue(ctx context.Context) (Catalogue, error) {
	out := Catalogue{Plans: []Plan{}, Tiers: []Tier{}, Features: []PlanFeature{}}
	groups, err := s.Q.SubscriberBreakdown(ctx)
	if err != nil {
		return out, err
	}
	users := map[string]int64{}
	for _, g := range groups {
		users[g.PlanCode] += g.Users
	}
	plans, err := s.Q.ListAllSubscriptionPlans(ctx)
	if err != nil {
		return out, err
	}
	for _, p := range plans {
		out.Plans = append(out.Plans, planFromRow(p, users[p.Code]))
	}
	tiers, err := s.Q.ListSubscriptionTiers(ctx)
	if err != nil {
		return out, err
	}
	feats, err := s.Q.ListSubscriptionEntitlements(ctx)
	if err != nil {
		return out, err
	}
	grants, err := s.Q.ListTierEntitlements(ctx)
	if err != nil {
		return out, err
	}
	for _, t := range tiers {
		out.Tiers = append(out.Tiers, Tier{Code: t.Code, Name: t.Name})
	}
	for _, f := range feats {
		pf := PlanFeature{Code: f.Code, Name: f.Name, Description: f.Description, Available: f.Available, Metered: metered(f.Code), Tiers: map[string]Grant{}}
		for _, t := range tiers {
			pf.Tiers[t.Code] = Grant{}
		}
		for _, g := range grants {
			if g.Entitlement == f.Code {
				pf.Tiers[g.Tier] = Grant{Granted: true, DailyLimit: g.DailyLimit}
			}
		}
		out.Features = append(out.Features, pf)
	}
	return out, nil
}

func metered(code string) bool { return code == subscriptions.EntAIChat }

func planFromRow(p db.SubscriptionPlan, users int64) Plan {
	return Plan{Code: p.Code, Tier: p.Tier, Name: p.Name, BillingInterval: p.BillingInterval, IOSProductID: p.IosProductID,
		AndroidProductID: p.AndroidProductID, Recommended: p.Recommended, SortOrder: p.SortOrder, IsActive: p.IsActive, Subscribers: users}
}

type PlanPatch struct {
	Name        *string `json:"name"`
	IsActive    *bool   `json:"is_active"`
	Recommended *bool   `json:"recommended"`
	SortOrder   *int32  `json:"sort_order"`
}

// UpdatePlan changes how a plan is offered in the app. It never changes what the store charges, and people who already
// have the plan keep it.
func (s *Service) UpdatePlan(ctx context.Context, actor uuid.UUID, code string, in PlanPatch) (Plan, error) {
	var out Plan
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		p, err := found(q.GetSubscriptionPlanForUpdate(ctx, code))
		if err != nil {
			return err
		}
		if in.Name != nil {
			n := strings.TrimSpace(httpx.CleanText(*in.Name, 40))
			in.Name = &n
		}
		changes := map[string]change{}
		track(changes, "name", &p.Name, in.Name)
		track(changes, "is_active", &p.IsActive, in.IsActive)
		track(changes, "sort_order", &p.SortOrder, in.SortOrder)
		track(changes, "recommended", &p.Recommended, in.Recommended)
		if !p.IsActive && p.Recommended { // a hidden plan cannot be the highlighted one
			no := false
			track(changes, "recommended", &p.Recommended, &no)
		}
		v := httpx.NewValidator()
		v.Check(p.Name != "", "name", "is required")
		v.Check(p.SortOrder >= 0 && p.SortOrder <= 10000, "sort_order", "must be 0 to 10000")
		if err := v.Err(); err != nil {
			return err
		}
		if p.Tier == subscriptions.TierFree && (!p.IsActive || p.Recommended) {
			return conflict("The free plan is always offered and cannot be the recommended one.")
		}
		out = planFromRow(p, 0)
		if len(changes) == 0 {
			return nil
		}
		if p.Recommended {
			if err := q.ClearRecommendedPlan(ctx, code); err != nil {
				return err
			}
		}
		if _, err := q.UpdateSubscriptionPlan(ctx, db.UpdateSubscriptionPlanParams{Code: code, Name: p.Name, IsActive: p.IsActive,
			Recommended: p.Recommended, SortOrder: p.SortOrder}); err != nil {
			return err
		}
		return audit(ctx, q, "plan", code, "updated", &actor, changes)
	})
	return out, err
}

type FeaturePatch struct {
	Name        *string `json:"name"`
	Description *string `json:"description"`
	Available   *bool   `json:"available"`
}

// UpdateFeature edits a paid feature's words on the paywall, or stops selling and enforcing it.
func (s *Service) UpdateFeature(ctx context.Context, actor uuid.UUID, code string, in FeaturePatch) error {
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		f, err := found(q.GetSubscriptionFeature(ctx, code))
		if err != nil {
			return err
		}
		clean := func(p *string, max int) *string {
			if p == nil {
				return nil
			}
			c := strings.TrimSpace(httpx.CleanText(*p, max))
			return &c
		}
		changes := map[string]change{}
		track(changes, "name", &f.Name, clean(in.Name, 60))
		track(changes, "description", &f.Description, clean(in.Description, 200))
		track(changes, "available", &f.Available, in.Available)
		v := httpx.NewValidator()
		v.Check(f.Name != "", "name", "is required")
		v.Check(f.Description != "", "description", "is required")
		if err := v.Err(); err != nil || len(changes) == 0 {
			return err
		}
		if _, err := q.UpdateSubscriptionFeature(ctx, db.UpdateSubscriptionFeatureParams{Code: code, Name: f.Name, Description: f.Description, Available: f.Available}); err != nil {
			return err
		}
		return audit(ctx, q, "plan_feature", code, "updated", &actor, changes)
	})
}

// SetGrant decides whether a tier includes a feature and, for metered features, how much of it per day.
func (s *Service) SetGrant(ctx context.Context, actor uuid.UUID, code, tier string, in Grant) error {
	v := httpx.NewValidator()
	v.Check(in.DailyLimit == nil || (*in.DailyLimit >= 1 && *in.DailyLimit <= 10000), "daily_limit", "must be 1 to 10000")
	v.Check(in.DailyLimit == nil || metered(code), "daily_limit", "this feature is not counted per day")
	if err := v.Err(); err != nil {
		return err
	}
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		if _, err := found(q.GetSubscriptionFeature(ctx, code)); err != nil {
			return err
		}
		tiers, err := q.ListSubscriptionTiers(ctx)
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(tiers, func(t db.SubscriptionTier) bool { return t.Code == tier }) {
			return httpx.ErrNotFound
		}
		var before Grant
		cur, err := q.GetTierFeature(ctx, db.GetTierFeatureParams{Tier: tier, Entitlement: code})
		if err == nil {
			before = Grant{Granted: true, DailyLimit: cur.DailyLimit}
		} else if !database.IsNotFound(err) {
			return err
		}
		if in.Granted {
			err = q.UpsertTierFeature(ctx, db.UpsertTierFeatureParams{Tier: tier, Entitlement: code, DailyLimit: in.DailyLimit})
		} else {
			in.DailyLimit = nil
			err = q.DeleteTierFeature(ctx, db.DeleteTierFeatureParams{Tier: tier, Entitlement: code})
		}
		if err != nil {
			return err
		}
		return audit(ctx, q, "plan_feature", code, "grant_changed", &actor, map[string]any{"tier": tier, "before": before, "after": in})
	})
}

// ---------- revenue ----------

type Revenue struct {
	From         string            `json:"from"`
	To           string            `json:"to"`
	Totals       []RevenueTotal    `json:"totals"`
	Subscribers  []SubscriberGroup `json:"subscribers"`
	Transactions []Transaction     `json:"transactions"`
	Webhooks     []WebhookCount    `json:"webhooks_30d"`
	Events       []WebhookEvent    `json:"webhook_events"`
}

// RevenueTotal is gross store revenue in integer minor units, before the store's commission and taxes.
type RevenueTotal struct {
	Environment   string `json:"environment"`
	Currency      string `json:"currency"`
	Store         string `json:"store"`
	Payments      int64  `json:"payments"`
	NetMinor      int64  `json:"net_minor"`
	RefundedMinor int64  `json:"refunded_minor"`
}

type WebhookEvent struct {
	ID         uuid.UUID `json:"id"`
	Type       string    `json:"type"`
	Status     string    `json:"status"`
	Attempts   int32     `json:"attempts"`
	Error      *string   `json:"error"`
	ReceivedAt time.Time `json:"received_at"`
}

// Revenue covers whole UTC days, `to` included.
func (s *Service) Revenue(ctx context.Context, from, to time.Time) (Revenue, error) {
	out := Revenue{From: from.Format(time.DateOnly), To: to.Format(time.DateOnly), Totals: []RevenueTotal{}, Events: []WebhookEvent{}}
	rows, err := s.Q.RevenueByCurrency(ctx, db.RevenueByCurrencyParams{FromTs: from, ToTs: to.AddDate(0, 0, 1)})
	if err != nil {
		return out, err
	}
	for _, r := range rows {
		out.Totals = append(out.Totals, RevenueTotal(r))
	}
	if out.Subscribers, err = s.subscribers(ctx); err != nil {
		return out, err
	}
	if out.Transactions, err = s.transactions(ctx, nil, 50); err != nil {
		return out, err
	}
	if out.Webhooks, err = s.webhookCounts(ctx); err != nil {
		return out, err
	}
	ev, err := s.Q.AdminListWebhookEvents(ctx, db.AdminListWebhookEventsParams{Lim: 50})
	for _, e := range ev {
		out.Events = append(out.Events, WebhookEvent{ID: e.ID, Type: e.EventType, Status: e.ProcessingStatus, Attempts: e.Attempts, Error: e.ErrorMessage, ReceivedAt: e.ReceivedAt.UTC()})
	}
	return out, err
}

// RetryWebhook processes a failed purchase event again.
func (s *Service) RetryWebhook(ctx context.Context, actor, id uuid.UUID) (string, error) {
	if _, err := found(s.Q.GetWebhookEvent(ctx, id)); err != nil {
		return "", err
	}
	out, perr := s.Subs.ProcessStoredEvent(ctx, id) // a failure is stored on the event and shown there
	if out == "" {
		return "", perr
	}
	return out, audit(ctx, s.Q, "webhook", id.String(), "retried", &actor, map[string]string{"outcome": out})
}

// ---------- audit ----------

type AuditEntry struct {
	Area       string          `json:"area"`
	EntityKey  string          `json:"entity_key"`
	Label      string          `json:"label"`
	Action     string          `json:"action"`
	Changes    json.RawMessage `json:"changes"`
	ActorEmail *string         `json:"actor_email"`
	CreatedAt  time.Time       `json:"created_at"`
}

type AuditPage struct {
	Items      []AuditEntry `json:"items"`
	NextBefore *time.Time   `json:"next_before"`
}

func (s *Service) Audit(ctx context.Context, area, key *string, before *time.Time, limit int32) (AuditPage, error) {
	if limit <= 0 {
		limit = 50
	}
	rows, err := s.Q.ListAudit(ctx, db.ListAuditParams{Area: area, EntityKey: key, Before: before, Lim: limit + 1})
	if err != nil {
		return AuditPage{}, err
	}
	out := AuditPage{Items: []AuditEntry{}}
	for i, r := range rows {
		if i == int(limit) {
			t := out.Items[i-1].CreatedAt
			out.NextBefore = &t
			break
		}
		out.Items = append(out.Items, AuditEntry{Area: r.Area, EntityKey: r.EntityKey, Label: r.Label, Action: r.Action, Changes: r.Changes,
			ActorEmail: r.ActorEmail, CreatedAt: r.CreatedAt.UTC()})
	}
	return out, nil
}
