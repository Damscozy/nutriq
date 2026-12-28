package adminpanel

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/revenuecat"
)

// Pricer is the part of RevenueCat's API v2 that prices need. *revenuecat.Client implements it; tests use a fake.
type Pricer interface {
	Apps(ctx context.Context) ([]revenuecat.App, error)
	Products(ctx context.Context) ([]revenuecat.Product, error)
	StoreState(ctx context.Context, productID string) (revenuecat.StoreState, error)
	CreatePlan(ctx context.Context, states []revenuecat.DesiredState) (revenuecat.Plan, error)
	GetPlan(ctx context.Context, id string) (revenuecat.Plan, error)
	StartPlanning(ctx context.Context, id string) error
	Apply(ctx context.Context, id string) error
	Discard(ctx context.Context, id string) error
}

const (
	storeTest = "test_store"
	storeIOS  = "app_store"
	storePlay = "play_store"

	statusPreparing = "preparing"
	statusReady     = "ready"
	statusBlocked   = "blocked"
	statusNoChange  = "no_change"
	statusApplying  = "applying"
	statusApplied   = "applied"
	statusFailed    = "failed"
	statusDiscarded = "discarded"
	statusExpired   = "expired"

	// largeChange is the share of the old price from which applying needs a second, explicit yes.
	largeChange = 0.5
	// stuckAfter is when a request that never reached RevenueCat is given up.
	stuckAfter = 2 * time.Minute
)

var (
	errPricingOff = httpx.NewError(http.StatusServiceUnavailable, httpx.CodeNotConfigured,
		"Prices need REVENUECAT_V2_API_KEY on the server. See docs/admin-dashboard.md.")
	reAmount   = regexp.MustCompile(`^\d{1,9}(\.\d{1,2})?$`)
	reCurrency = regexp.MustCompile(`^[A-Z]{3}$`)
	reRegion   = regexp.MustCompile(`^[A-Z]{2}$`)
	stores     = []string{storeIOS, storePlay, storeTest}
)

// storeErr turns a RevenueCat failure into something an admin can act on.
func storeErr(err error) error {
	var api *revenuecat.APIError
	if !errors.As(err, &api) {
		return httpx.NewError(http.StatusBadGateway, httpx.CodeServiceUnavailable, "RevenueCat did not answer. Please try again shortly.").Wrap(err)
	}
	switch api.Status {
	case http.StatusUnauthorized, http.StatusForbidden:
		return httpx.NewError(http.StatusBadGateway, httpx.CodeNotConfigured,
			"RevenueCat refused the server's key. It needs a v2 secret key with read access to apps and read and write access to products.").Wrap(err)
	case http.StatusLocked:
		return conflict("Another price change is open in RevenueCat. Finish or discard it there first.").Wrap(err)
	case http.StatusTooManyRequests:
		return httpx.NewError(http.StatusTooManyRequests, httpx.CodeRateLimited, "RevenueCat is busy. Please try again in a minute.").Wrap(err)
	}
	if api.Status >= 500 {
		return httpx.NewError(http.StatusBadGateway, httpx.CodeServiceUnavailable, "RevenueCat had a problem. Please try again shortly.").Wrap(err)
	}
	return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "RevenueCat said: "+api.Message).Wrap(err)
}

// ---------- reading prices ----------

type StoreInfo struct {
	Store     string `json:"store"`
	Connected bool   `json:"connected"`
}

type RegionPrice struct {
	// Region is a two-letter country code; empty in the Test Store, which prices by currency.
	Region       string  `json:"region"`
	Currency     string  `json:"currency"`
	AmountMicros int64   `json:"amount_micros"`
	Scheduled    *int64  `json:"scheduled_micros,omitempty"`
	ScheduledOn  *string `json:"scheduled_on,omitempty"`
}

type ProductPrices struct {
	ProductID       string        `json:"product_id"`
	PlanCode        string        `json:"plan_code"`
	PlanName        string        `json:"plan_name"`
	BillingInterval string        `json:"billing_interval"`
	PlanActive      bool          `json:"plan_active"`
	StoreIdentifier string        `json:"store_identifier"`
	StoreStatus     string        `json:"store_status"`
	Approved        bool          `json:"approved"`
	Prices          []RegionPrice `json:"prices"`
	Error           *string       `json:"error"`
}

type Pricing struct {
	Store    string          `json:"store"`
	Stores   []StoreInfo     `json:"stores"`
	Products []ProductPrices `json:"products"`
	Open     *PriceChange    `json:"open_change"`
}

type linked struct {
	product revenuecat.Product
	plan    db.SubscriptionPlan
}

// linkedProducts finds the store products behind NutriQ's plans. Products no plan uses are left out, so the dashboard
// cannot reprice something the app does not sell.
func (s *Service) linkedProducts(ctx context.Context, store string) ([]linked, []StoreInfo, error) {
	apps, err := s.Store.Apps(ctx)
	if err != nil {
		return nil, nil, storeErr(err)
	}
	infos := make([]StoreInfo, 0, len(stores))
	appIDs := map[string]bool{}
	connected := false
	for _, st := range stores {
		in := StoreInfo{Store: st}
		for _, a := range apps {
			if a.Type == st {
				in.Connected = in.Connected || a.StoreConnected()
				if st == store {
					appIDs[a.ID] = true
				}
			}
		}
		if st == store {
			connected = in.Connected
		}
		infos = append(infos, in)
	}
	if !connected {
		return nil, infos, nil
	}
	products, err := s.Store.Products(ctx)
	if err != nil {
		return nil, nil, storeErr(err)
	}
	plans, err := s.Q.ListAllSubscriptionPlans(ctx)
	if err != nil {
		return nil, nil, err
	}
	var out []linked
	for _, pl := range plans {
		want := pl.IosProductID // the Test Store uses the iOS ids
		if store == storePlay {
			want = pl.AndroidProductID
		}
		for _, p := range products {
			if want != nil && appIDs[p.AppID] && p.StoreIdentifier == *want && p.State != "inactive" {
				out = append(out, linked{product: p, plan: pl})
			}
		}
	}
	return out, infos, nil
}

func pricesOf(st revenuecat.StoreState) []RegionPrice {
	out := []RegionPrice{}
	for cur, p := range st.Common.Pricing.Currency {
		out = append(out, RegionPrice{Currency: cur, AmountMicros: p.AmountMicros})
	}
	for reg, p := range st.Common.Pricing.Territory {
		rp := RegionPrice{Region: reg, Currency: p.Currency, AmountMicros: p.AmountMicros}
		if sc, ok := st.StoreState.Scheduled[reg]; ok {
			m := sc.AmountMicros
			rp.Scheduled, rp.ScheduledOn = &m, sc.StartDate
		}
		out = append(out, rp)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Region+out[i].Currency < out[j].Region+out[j].Currency })
	return out
}

func approved(st revenuecat.StoreState) bool {
	return st.Store == storeIOS && st.StoreStatus.RawStatus != nil && *st.StoreStatus.RawStatus == "APPROVED"
}

// readStates reads products live from the store, a few at a time to stay well inside RevenueCat's rate limit.
func (s *Service) readStates(ctx context.Context, ids []string) (map[string]revenuecat.StoreState, map[string]error) {
	states, errs := map[string]revenuecat.StoreState{}, map[string]error{}
	var mu sync.Mutex
	var wg sync.WaitGroup
	slots := make(chan struct{}, 4)
	for _, id := range ids {
		wg.Add(1)
		go func() {
			defer wg.Done()
			slots <- struct{}{}
			defer func() { <-slots }()
			st, err := s.Store.StoreState(ctx, id)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				errs[id] = err
				return
			}
			states[id] = st
		}()
	}
	wg.Wait()
	return states, errs
}

// Prices reads what one store charges now. Nothing is cached: an old price here could lead to a wrong change.
func (s *Service) Prices(ctx context.Context, store string) (Pricing, error) {
	if s.Store == nil {
		return Pricing{}, errPricingOff
	}
	if !slices.Contains(stores, store) {
		return Pricing{}, httpx.Validation(map[string]string{"store": "must be app_store, play_store or test_store"})
	}
	links, infos, err := s.linkedProducts(ctx, store)
	if err != nil {
		return Pricing{}, err
	}
	out := Pricing{Store: store, Stores: infos, Products: []ProductPrices{}}
	ids := make([]string, 0, len(links))
	for _, l := range links {
		ids = append(ids, l.product.ID)
	}
	states, errs := s.readStates(ctx, ids)
	for _, l := range links {
		pp := ProductPrices{ProductID: l.product.ID, PlanCode: l.plan.Code, PlanName: l.plan.Name, BillingInterval: l.plan.BillingInterval,
			PlanActive: l.plan.IsActive, StoreIdentifier: l.product.StoreIdentifier, Prices: []RegionPrice{}}
		if err := errs[l.product.ID]; err != nil {
			m := httpx.AsError(storeErr(err)).Message
			pp.Error = &m
		} else {
			st := states[l.product.ID]
			pp.StoreStatus, pp.Approved, pp.Prices = st.StoreStatus.Status, approved(st), pricesOf(st)
		}
		out.Products = append(out.Products, pp)
	}
	open, err := s.openChange(ctx)
	out.Open = open
	return out, err
}

// ---------- price changes ----------

type PriceItemInput struct {
	ProductID string `json:"product_id"`
	Region    string `json:"region"`
	Currency  string `json:"currency"`
	Amount    string `json:"amount"` // decimal text such as "2500" or "2500.50", never a float
}

type PriceChangeInput struct {
	Store  string           `json:"store"`
	Reason string           `json:"reason"`
	Items  []PriceItemInput `json:"items"`
	// StartDate is needed for App Store subscriptions that Apple has approved: Apple never changes those at once.
	StartDate *string `json:"start_date"`
	// KeepExisting lets current App Store subscribers keep paying their old price.
	KeepExisting *bool `json:"keep_existing_price"`
	// MatchOtherCountries also sets every country not listed, from the converted price of this one.
	MatchOtherCountries bool `json:"match_other_countries"`
}

type PriceItem struct {
	ProductID       string `json:"product_id"`
	PlanCode        string `json:"plan_code"`
	PlanName        string `json:"plan_name"`
	BillingInterval string `json:"billing_interval"`
	StoreIdentifier string `json:"store_identifier"`
	Region          string `json:"region"`
	Currency        string `json:"currency"`
	FromMicros      *int64 `json:"from_micros"`
	ToMicros        int64  `json:"to_micros"`
	Large           bool   `json:"large"`
}

type PriceOptions struct {
	StartDate           *string `json:"start_date"`
	KeepExisting        bool    `json:"keep_existing_price"`
	MatchOtherCountries bool    `json:"match_other_countries"`
}

type ReviewItem struct {
	StoreIdentifier string               `json:"store_identifier"`
	Diff            []revenuecat.Diff    `json:"diff"`
	Warnings        []revenuecat.Warning `json:"warnings"`
	Error           *string              `json:"error"`
}

type Review struct {
	Items    []ReviewItem         `json:"items"`
	Warnings []revenuecat.Warning `json:"warnings"`
}

type PriceChange struct {
	ID         uuid.UUID    `json:"id"`
	Store      string       `json:"store"`
	Status     string       `json:"status"`
	Reason     string       `json:"reason"`
	Items      []PriceItem  `json:"items"`
	Options    PriceOptions `json:"options"`
	Review     Review       `json:"review"`
	ReviewHash *string      `json:"review_hash"`
	Error      *string      `json:"error"`
	CreatedBy  *uuid.UUID   `json:"created_by"`
	AppliedBy  *uuid.UUID   `json:"applied_by"`
	CreatedAt  time.Time    `json:"created_at"`
	UpdatedAt  time.Time    `json:"updated_at"`
	AppliedAt  *time.Time   `json:"applied_at"`
}

func priceChangeFromRow(r db.PriceChange) PriceChange {
	out := PriceChange{ID: r.ID, Store: r.Store, Status: r.Status, Reason: r.Reason, Items: []PriceItem{}, Error: r.ErrorMessage,
		ReviewHash: r.ReviewHash, CreatedBy: r.CreatedBy, AppliedBy: r.AppliedBy, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC(), AppliedAt: r.AppliedAt}
	_ = json.Unmarshal(r.Items, &out.Items)
	_ = json.Unmarshal(r.Options, &out.Options)
	_ = json.Unmarshal(r.Review, &out.Review)
	if out.Review.Items == nil {
		out.Review.Items = []ReviewItem{}
	}
	if out.Review.Warnings == nil {
		out.Review.Warnings = []revenuecat.Warning{}
	}
	return out
}

// parseMicros reads decimal text exactly: "2500.5" is 2500500000.
func parseMicros(s string) (int64, bool) {
	if !reAmount.MatchString(s) {
		return 0, false
	}
	whole, frac, _ := strings.Cut(s, ".")
	for len(frac) < 6 {
		frac += "0"
	}
	n, err := strconv.ParseInt(whole+frac, 10, 64)
	return n, err == nil && n > 0
}

func isLarge(from *int64, to int64) bool {
	return from != nil && *from > 0 && math.Abs(float64(to-*from))/float64(*from) >= largeChange
}

func (s *Service) openChange(ctx context.Context) (*PriceChange, error) {
	row, err := s.Q.OpenPriceChange(ctx)
	if database.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	pc, err := s.refresh(ctx, row)
	if err != nil {
		// RevenueCat may be down. The stored state is still worth showing.
		pc = priceChangeFromRow(row)
	}
	if !slices.Contains([]string{statusPreparing, statusReady, statusBlocked, statusApplying}, pc.Status) {
		return nil, nil
	}
	return &pc, nil
}

// CreatePriceChange checks the request against the live prices and asks RevenueCat to prepare it. No price changes
// until ApplyPriceChange.
func (s *Service) CreatePriceChange(ctx context.Context, actor uuid.UUID, in PriceChangeInput) (PriceChange, error) {
	if s.Store == nil {
		return PriceChange{}, errPricingOff
	}
	in.Reason = strings.TrimSpace(httpx.CleanText(in.Reason, 300))
	v := httpx.NewValidator()
	v.Check(slices.Contains(stores, in.Store), "store", "must be app_store, play_store or test_store")
	v.Check(len(in.Reason) >= 3, "reason", "is required")
	v.Check(len(in.Items) >= 1 && len(in.Items) <= 50, "items", "must have 1 to 50 prices")
	v.Check(!in.MatchOtherCountries || in.Store != storeTest, "match_other_countries", "is not available in the Test Store")
	v.Check(in.StartDate == nil || in.Store == storeIOS, "start_date", "is only for the App Store")
	if in.StartDate != nil {
		d, err := time.Parse(time.DateOnly, *in.StartDate)
		// Apple's day changes at 15:00 UTC, and the date must be after the current one.
		first := s.now().Add(9*time.Hour).Truncate(24*time.Hour).AddDate(0, 0, 1)
		v.Check(err == nil && !d.Before(first), "start_date", "must be "+first.Format(time.DateOnly)+" or later")
	}
	amounts := make([]int64, len(in.Items))
	seen := map[string]bool{}
	for i := range in.Items {
		it := &in.Items[i]
		it.Region, it.Currency = strings.ToUpper(strings.TrimSpace(it.Region)), strings.ToUpper(strings.TrimSpace(it.Currency))
		f := fmt.Sprintf("items.%d", i)
		m, ok := parseMicros(strings.TrimSpace(it.Amount))
		amounts[i] = m
		v.Check(ok, f+".amount", "must be a price above 0 with at most 2 decimals")
		v.Check(reCurrency.MatchString(it.Currency), f+".currency", "must be a 3-letter currency")
		v.Check((in.Store == storeTest) == (it.Region == ""), f+".region", "is required, except in the Test Store")
		v.Check(it.Region == "" || reRegion.MatchString(it.Region), f+".region", "must be a 2-letter country")
		k := it.ProductID + "|" + it.Region + "|" + it.Currency
		if it.Region != "" {
			k = it.ProductID + "|" + it.Region
		}
		v.Check(!seen[k], f+".product_id", "is listed twice")
		seen[k] = true
	}
	if in.MatchOtherCountries {
		regions := map[string]bool{}
		for _, it := range in.Items {
			regions[it.Region] = true
		}
		v.Check(len(regions) == 1, "match_other_countries", "works with one country at a time")
	}
	if err := v.Err(); err != nil {
		return PriceChange{}, err
	}

	if open, err := s.openChange(ctx); err != nil {
		return PriceChange{}, err
	} else if open != nil {
		return PriceChange{}, conflict("Another price change is still open. Apply or discard it first.").WithDetails(map[string]string{"price_change_id": open.ID.String()})
	}

	links, infos, err := s.linkedProducts(ctx, in.Store)
	if err != nil {
		return PriceChange{}, err
	}
	for _, i := range infos {
		if i.Store == in.Store && !i.Connected {
			return PriceChange{}, conflict("This store is not connected in RevenueCat yet, so its prices cannot be changed from here.")
		}
	}
	byID := map[string]linked{}
	for _, l := range links {
		byID[l.product.ID] = l
	}
	var ids []string
	for i, it := range in.Items {
		if _, ok := byID[it.ProductID]; !ok {
			v.Add(fmt.Sprintf("items.%d.product_id", i), "is not a NutriQ plan in this store")
		} else if !slices.Contains(ids, it.ProductID) {
			ids = append(ids, it.ProductID)
		}
	}
	if err := v.Err(); err != nil {
		return PriceChange{}, err
	}
	states, errs := s.readStates(ctx, ids)
	for _, e := range errs {
		return PriceChange{}, storeErr(e)
	}

	opts := PriceOptions{StartDate: in.StartDate, KeepExisting: in.Store == storeIOS && (in.KeepExisting == nil || *in.KeepExisting), MatchOtherCountries: in.MatchOtherCountries}
	items := make([]PriceItem, 0, len(in.Items))
	for i, it := range in.Items {
		l, st := byID[it.ProductID], states[it.ProductID]
		pi := PriceItem{ProductID: it.ProductID, PlanCode: l.plan.Code, PlanName: l.plan.Name, BillingInterval: l.plan.BillingInterval,
			StoreIdentifier: l.product.StoreIdentifier, Region: it.Region, Currency: it.Currency, ToMicros: amounts[i]}
		for _, p := range pricesOf(st) {
			if p.Region != it.Region || (p.Region == "" && p.Currency != it.Currency) {
				continue
			}
			from := p.AmountMicros
			pi.FromMicros = &from
			v.Check(p.Currency == it.Currency, fmt.Sprintf("items.%d.currency", i), "this country is priced in "+p.Currency)
		}
		pi.Large = isLarge(pi.FromMicros, pi.ToMicros)
		v.Check(!approved(st) || pi.FromMicros == nil || in.StartDate != nil, "start_date", "is required: Apple changes approved subscriptions only from a future date")
		items = append(items, pi)
	}
	if err := v.Err(); err != nil {
		return PriceChange{}, err
	}

	itemsJSON, _ := json.Marshal(items)
	optsJSON, _ := json.Marshal(opts)
	var row db.PriceChange
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		if row, err = q.InsertPriceChange(ctx, db.InsertPriceChangeParams{Store: in.Store, Reason: in.Reason, Items: itemsJSON, Options: optsJSON, CreatedBy: &actor}); err != nil {
			return err
		}
		return audit(ctx, q, "price_change", row.ID.String(), "requested", &actor, map[string]any{"store": in.Store, "reason": in.Reason, "items": items, "options": opts})
	})
	if err != nil {
		return PriceChange{}, err
	}

	plan, err := s.Store.CreatePlan(ctx, desiredStates(in.Store, items, opts, states))
	if err == nil {
		row.RcPlanID = &plan.ID
		if row, err = s.saveChange(ctx, s.Q, row); err != nil {
			return PriceChange{}, err
		}
		err = s.Store.StartPlanning(ctx, plan.ID)
	}
	if err != nil {
		serr := storeErr(err)
		m := httpx.AsError(serr).Message
		if row.RcPlanID != nil {
			_ = s.Store.Discard(ctx, *row.RcPlanID) // best effort: an open draft would block the next change
		}
		row.Status, row.ErrorMessage = statusFailed, &m
		if _, uerr := s.saveChange(ctx, s.Q, row); uerr != nil {
			return PriceChange{}, uerr
		}
		return PriceChange{}, serr
	}
	return priceChangeFromRow(row), nil
}

// desiredStates builds one entry per product, in the shape each store takes.
func desiredStates(store string, items []PriceItem, opts PriceOptions, states map[string]revenuecat.StoreState) []revenuecat.DesiredState {
	var out []revenuecat.DesiredState
	pricing := map[string]map[string]any{}
	for _, it := range items {
		pr := pricing[it.ProductID]
		if pr == nil {
			pr = map[string]any{}
			pricing[it.ProductID] = pr
			ds := revenuecat.DesiredState{ProductID: it.ProductID, Store: store, Common: map[string]any{"pricing": pr}}
			if store == storeIOS {
				ds.StoreState = map[string]any{"preserve_current_subscription_price": opts.KeepExisting}
			}
			if opts.MatchOtherCountries {
				pr["equalize_product_prices"] = map[string]any{"base_territory": it.Region}
			}
			out = append(out, ds)
		}
		key, entry, at := "currency_prices", map[string]any{"amount_micros": it.ToMicros}, it.Currency
		if store != storeTest {
			key, at = "territory_prices", it.Region
			entry["currency"] = it.Currency
			// A first price must start at once, and so must any price before approval.
			if opts.StartDate != nil && it.FromMicros != nil && approved(states[it.ProductID]) {
				entry["start_date"] = *opts.StartDate
			}
		}
		m, _ := pr[key].(map[string]any)
		if m == nil {
			m = map[string]any{}
			pr[key] = m
		}
		m[at] = entry
	}
	return out
}

func (s *Service) saveChange(ctx context.Context, q *db.Queries, r db.PriceChange) (db.PriceChange, error) {
	return q.UpdatePriceChange(ctx, db.UpdatePriceChangeParams{ID: r.ID, Status: r.Status, RcPlanID: r.RcPlanID, Review: r.Review,
		ReviewHash: r.ReviewHash, ErrorMessage: r.ErrorMessage, AppliedBy: r.AppliedBy, AppliedAt: r.AppliedAt})
}

func finished(status string) bool {
	return slices.Contains([]string{statusNoChange, statusApplied, statusFailed, statusDiscarded, statusExpired}, status)
}

// readPlan turns a RevenueCat plan into our status, review and error.
func readPlan(p revenuecat.Plan) (status string, review Review, errMsg *string) {
	review = Review{Items: []ReviewItem{}, Warnings: p.Warnings}
	blocked := false
	for _, it := range p.PlanItems {
		ri := ReviewItem{Diff: it.Diff, Warnings: it.Warnings, Error: it.ErrorMessage}
		if it.StoreIdentifier != nil {
			ri.StoreIdentifier = *it.StoreIdentifier
		}
		if it.ApplyErrorMessage != nil {
			ri.Error = it.ApplyErrorMessage
		}
		for _, w := range it.Warnings {
			blocked = blocked || w.Severity == "blocker"
		}
		blocked = blocked || it.ErrorMessage != nil
		if ri.Error != nil && errMsg == nil {
			errMsg = ri.Error
		}
		review.Items = append(review.Items, ri)
	}
	if p.ErrorMessage != nil {
		errMsg = p.ErrorMessage
	}
	switch p.Status {
	case "planned":
		status = statusReady
		if blocked || !slices.Contains(p.Actions, "apply") {
			status = statusBlocked
		}
	case "planned_and_finished":
		status = statusNoChange
	case "apply_queued", "applying":
		status = statusApplying
	case "applied":
		status = statusApplied
	case "plan_errored", "apply_errored":
		status = statusFailed
		if errMsg == nil {
			m := "RevenueCat could not finish this change."
			errMsg = &m
		}
	case "discarded", "cancelled":
		status = statusDiscarded
	case "expired":
		status = statusExpired
	default: // draft, plan_queued, planning
		status = statusPreparing
	}
	return status, review, errMsg
}

// hashReview identifies what the admin was shown. Each product's differences and warnings count; progress does not.
func hashReview(r Review) string {
	b, _ := json.Marshal(r)
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

// refresh brings an open change up to date with RevenueCat.
func (s *Service) refresh(ctx context.Context, row db.PriceChange) (PriceChange, error) {
	if finished(row.Status) {
		return priceChangeFromRow(row), nil
	}
	if row.RcPlanID == nil {
		if s.now().Sub(row.CreatedAt) > stuckAfter {
			m := "The request never reached RevenueCat. Nothing changed."
			row.Status, row.ErrorMessage = statusFailed, &m
			var err error
			if row, err = s.saveChange(ctx, s.Q, row); err != nil {
				return PriceChange{}, err
			}
		}
		return priceChangeFromRow(row), nil
	}
	if s.Store == nil {
		return PriceChange{}, errPricingOff
	}
	p, err := s.Store.GetPlan(ctx, *row.RcPlanID)
	var api *revenuecat.APIError
	if errors.As(err, &api) && api.Status == http.StatusNotFound {
		p, err = revenuecat.Plan{Status: "expired"}, nil // gone at RevenueCat; keeping it open would block every later change
	}
	if err != nil {
		return PriceChange{}, storeErr(err)
	}
	var out PriceChange
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		cur, err := q.GetPriceChangeForUpdate(ctx, row.ID)
		if err != nil {
			return err
		}
		if finished(cur.Status) { // another request got here first
			out = priceChangeFromRow(cur)
			return nil
		}
		status, review, msg := readPlan(p)
		h := hashReview(review)
		b, _ := json.Marshal(review)
		was := cur.Status
		cur.Status, cur.Review, cur.ReviewHash, cur.ErrorMessage = status, b, &h, msg
		if status == statusApplied {
			t := s.now()
			cur.AppliedAt = &t
		}
		if cur, err = s.saveChange(ctx, q, cur); err != nil {
			return err
		}
		out = priceChangeFromRow(cur)
		if was != status && (status == statusApplied || status == statusFailed) {
			return audit(ctx, q, "price_change", cur.ID.String(), status, cur.AppliedBy, map[string]any{"store": cur.Store, "error": msg})
		}
		return nil
	})
	return out, err
}

func (s *Service) PriceChange(ctx context.Context, id uuid.UUID) (PriceChange, error) {
	row, err := found(s.Q.GetPriceChange(ctx, id))
	if err != nil {
		return PriceChange{}, err
	}
	return s.refresh(ctx, row)
}

func (s *Service) PriceChanges(ctx context.Context) ([]PriceChange, error) {
	rows, err := s.Q.ListPriceChanges(ctx, 50)
	out := make([]PriceChange, 0, len(rows))
	for _, r := range rows {
		out = append(out, priceChangeFromRow(r))
	}
	return out, err
}

type ApplyInput struct {
	// ReviewHash proves the admin saw the differences that are about to be applied.
	ReviewHash   string `json:"review_hash"`
	ConfirmLarge bool   `json:"confirm_large"`
}

// ApplyPriceChange sends a reviewed change to the store.
func (s *Service) ApplyPriceChange(ctx context.Context, actor, id uuid.UUID, in ApplyInput) (PriceChange, error) {
	pc, err := s.PriceChange(ctx, id) // reads the plan again, so an expired or edited one is caught here
	if err != nil {
		return PriceChange{}, err
	}
	if pc.Status != statusReady {
		return PriceChange{}, conflict("This price change is " + strings.ReplaceAll(pc.Status, "_", " ") + ", so it cannot be applied.")
	}
	if pc.ReviewHash == nil || *pc.ReviewHash != in.ReviewHash {
		return PriceChange{}, conflict("The change is different from the one you reviewed. Please review it again.")
	}
	for _, it := range pc.Items {
		if it.Large && !in.ConfirmLarge {
			return PriceChange{}, httpx.Validation(map[string]string{"confirm_large": "a price changes by half or more; confirm that this is right"})
		}
	}
	var row db.PriceChange
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		if row, err = q.GetPriceChangeForUpdate(ctx, id); err != nil {
			return err
		}
		if row.Status != statusReady {
			return conflict("Someone else is already applying this change.")
		}
		row.Status, row.AppliedBy = statusApplying, &actor
		if row, err = s.saveChange(ctx, q, row); err != nil {
			return err
		}
		return audit(ctx, q, "price_change", id.String(), "apply_confirmed", &actor, map[string]any{"store": row.Store, "review_hash": in.ReviewHash})
	})
	if err != nil {
		return PriceChange{}, err
	}
	if err := s.Store.Apply(ctx, *row.RcPlanID); err != nil {
		if revenuecat.Refused(err) { // certainly not applied, so it can be tried again
			row.Status = statusReady
			if _, uerr := s.saveChange(ctx, s.Q, row); uerr != nil {
				return PriceChange{}, uerr
			}
		}
		// Otherwise it may have been applied: the next refresh asks RevenueCat what happened.
		return PriceChange{}, storeErr(err)
	}
	return priceChangeFromRow(row), nil
}

func (s *Service) DiscardPriceChange(ctx context.Context, actor, id uuid.UUID) (PriceChange, error) {
	pc, err := s.PriceChange(ctx, id)
	if err != nil {
		return PriceChange{}, err
	}
	if finished(pc.Status) {
		return pc, nil
	}
	if pc.Status == statusApplying {
		return PriceChange{}, conflict("This change is already on its way to the store.")
	}
	row, err := s.Q.GetPriceChange(ctx, id)
	if err != nil {
		return PriceChange{}, err
	}
	if row.RcPlanID != nil {
		if err := s.Store.Discard(ctx, *row.RcPlanID); err != nil {
			return PriceChange{}, storeErr(err)
		}
	}
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		if row, err = q.GetPriceChangeForUpdate(ctx, id); err != nil {
			return err
		}
		row.Status = statusDiscarded
		if row, err = s.saveChange(ctx, q, row); err != nil {
			return err
		}
		return audit(ctx, q, "price_change", id.String(), "discarded", &actor, map[string]any{"store": row.Store})
	})
	return priceChangeFromRow(row), err
}
