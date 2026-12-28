// Package regions owns supported countries, currencies and regional defaults (Phase 11). It is configuration only:
// changing a region never rewrites stored money, plans or historical records. See docs/regional-configuration.md.
package regions

import (
	"context"
	"encoding/json"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

type Region struct {
	CountryCode        string    `json:"country_code"`
	Name               string    `json:"name"`
	DefaultCurrency    string    `json:"default_currency"`
	DefaultLanguage    string    `json:"default_language"`
	SupportedLanguages []string  `json:"supported_languages"`
	DefaultTimezone    string    `json:"default_timezone"`
	MeasurementSystem  string    `json:"measurement_system"`
	DateFormat         string    `json:"date_format"`
	FirstDayOfWeek     int16     `json:"first_day_of_week"`
	Status             string    `json:"status"`
	FoodCoverage       string    `json:"food_coverage"`
	SortOrder          int32     `json:"sort_order"`
	UpdatedAt          time.Time `json:"updated_at"`
}

type Currency struct {
	Code      string `json:"code"`
	Name      string `json:"name"`
	Symbol    string `json:"symbol"`
	MinorUnit int16  `json:"minor_unit"`
	Enabled   bool   `json:"enabled"`
}

// Catalogue is the response of GET /regions: what the app may offer.
type Catalogue struct {
	Regions    []Region   `json:"regions"`
	Currencies []Currency `json:"currencies"`
}

type AuditEntry struct {
	ID          uuid.UUID       `json:"id"`
	Entity      string          `json:"entity"`
	EntityKey   string          `json:"entity_key"`
	ActorUserID *uuid.UUID      `json:"actor_user_id"`
	Changes     json.RawMessage `json:"changes"`
	CreatedAt   time.Time       `json:"created_at"`
}

var (
	statuses     = []string{"active", "beta", "disabled"}
	coverages    = []string{"curated", "partial", "none"}
	measurements = []string{"metric", "imperial"}
	DateFormats  = []string{"DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "YYYY/MM/DD"}
	reLangTag    = regexp.MustCompile(`^[a-z]{2,3}(-[A-Z]{2})?$`)
)

func fromRow(r db.Region) Region {
	return Region{CountryCode: r.CountryCode, Name: r.Name, DefaultCurrency: r.DefaultCurrency, DefaultLanguage: r.DefaultLanguage,
		SupportedLanguages: r.SupportedLanguages, DefaultTimezone: r.DefaultTimezone, MeasurementSystem: r.MeasurementSystem,
		DateFormat: r.DateFormat, FirstDayOfWeek: r.FirstDayOfWeek, Status: r.Status, FoodCoverage: r.FoodCoverage,
		SortOrder: r.SortOrder, UpdatedAt: r.UpdatedAt.UTC()}
}

func currencyFromRow(c db.Currency) Currency {
	return Currency{Code: c.Code, Name: c.Name, Symbol: c.Symbol, MinorUnit: c.MinorUnit, Enabled: c.Enabled}
}

type Service struct {
	Q  *db.Queries
	Tx database.TxRunner
}

// Catalogue lists regions and currencies. Users only see what is selectable (not disabled / enabled); admins see all.
func (s Service) Catalogue(ctx context.Context, all bool) (Catalogue, error) {
	rs, err := s.Q.ListRegions(ctx)
	if err != nil {
		return Catalogue{}, err
	}
	cs, err := s.Q.ListCurrencies(ctx)
	if err != nil {
		return Catalogue{}, err
	}
	out := Catalogue{Regions: []Region{}, Currencies: []Currency{}}
	for _, r := range rs {
		if all || r.Status != "disabled" {
			out.Regions = append(out.Regions, fromRow(r))
		}
	}
	for _, c := range cs {
		if all || c.Enabled {
			out.Currencies = append(out.Currencies, currencyFromRow(c))
		}
	}
	return out, nil
}

// SupportedCountry reports whether a user may choose this country (it exists and is not disabled).
func (s Service) SupportedCountry(ctx context.Context, code string) (bool, error) {
	r, err := s.Q.GetRegion(ctx, code)
	if database.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return r.Status != "disabled", nil
}

// SupportedCurrency reports whether a user may choose this currency.
func (s Service) SupportedCurrency(ctx context.Context, code string) (bool, error) {
	c, err := s.Q.GetCurrency(ctx, code)
	if database.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return c.Enabled, nil
}

// RegionPatch is an admin's partial update. Nil fields keep their value.
type RegionPatch struct {
	Name               *string   `json:"name"`
	DefaultCurrency    *string   `json:"default_currency"`
	DefaultLanguage    *string   `json:"default_language"`
	SupportedLanguages *[]string `json:"supported_languages"`
	DefaultTimezone    *string   `json:"default_timezone"`
	MeasurementSystem  *string   `json:"measurement_system"`
	DateFormat         *string   `json:"date_format"`
	FirstDayOfWeek     *int16    `json:"first_day_of_week"`
	Status             *string   `json:"status"`
	FoodCoverage       *string   `json:"food_coverage"`
	SortOrder          *int32    `json:"sort_order"`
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

// UpdateRegion applies an admin patch, validates the result as a whole and writes an audit entry in the same
// transaction. Disabling a region never touches profiles that already use it.
func (s Service) UpdateRegion(ctx context.Context, actor uuid.UUID, code string, p RegionPatch) (Region, error) {
	var out Region
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		cur, err := q.GetRegion(ctx, strings.ToUpper(code))
		if database.IsNotFound(err) {
			return httpx.ErrNotFound
		}
		if err != nil {
			return err
		}
		next := cur
		changes := map[string]change{}
		if p.Name != nil {
			n := httpx.CleanText(*p.Name, 80)
			p.Name = &n
		}
		if p.DefaultCurrency != nil {
			c := strings.ToUpper(strings.TrimSpace(*p.DefaultCurrency))
			p.DefaultCurrency = &c
		}
		track(changes, "name", &next.Name, p.Name)
		track(changes, "default_currency", &next.DefaultCurrency, p.DefaultCurrency)
		track(changes, "default_language", &next.DefaultLanguage, p.DefaultLanguage)
		track(changes, "default_timezone", &next.DefaultTimezone, p.DefaultTimezone)
		track(changes, "measurement_system", &next.MeasurementSystem, p.MeasurementSystem)
		track(changes, "date_format", &next.DateFormat, p.DateFormat)
		track(changes, "first_day_of_week", &next.FirstDayOfWeek, p.FirstDayOfWeek)
		track(changes, "status", &next.Status, p.Status)
		track(changes, "food_coverage", &next.FoodCoverage, p.FoodCoverage)
		track(changes, "sort_order", &next.SortOrder, p.SortOrder)
		if p.SupportedLanguages != nil && !slices.Equal(*p.SupportedLanguages, cur.SupportedLanguages) {
			changes["supported_languages"] = change{From: cur.SupportedLanguages, To: *p.SupportedLanguages}
			next.SupportedLanguages = *p.SupportedLanguages
		}

		v := httpx.NewValidator()
		v.Check(next.Name != "", "name", "is required")
		v.Check(slices.Contains(statuses, next.Status), "status", "must be active, beta or disabled")
		v.Check(slices.Contains(coverages, next.FoodCoverage), "food_coverage", "must be curated, partial or none")
		v.Check(slices.Contains(measurements, next.MeasurementSystem), "measurement_system", "must be metric or imperial")
		v.Check(slices.Contains(DateFormats, next.DateFormat), "date_format", "must be DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD or YYYY/MM/DD")
		v.Check(next.FirstDayOfWeek >= 0 && next.FirstDayOfWeek <= 6, "first_day_of_week", "must be 0 (Sunday) to 6")
		_, tzErr := time.LoadLocation(next.DefaultTimezone)
		v.Check(next.DefaultTimezone != "" && tzErr == nil, "default_timezone", "must be an IANA timezone")
		v.Check(len(next.SupportedLanguages) > 0 && len(next.SupportedLanguages) <= 10, "supported_languages", "must list 1 to 10 languages")
		for _, l := range next.SupportedLanguages {
			v.Check(reLangTag.MatchString(l), "supported_languages", "must be language tags such as en-NG")
		}
		v.Check(slices.Contains(next.SupportedLanguages, next.DefaultLanguage), "default_language", "must be one of supported_languages")
		if _, ok := changes["default_currency"]; ok || next.Status != "disabled" {
			c, err := q.GetCurrency(ctx, next.DefaultCurrency)
			v.Check(err == nil && c.Enabled, "default_currency", "must be an enabled currency")
		}
		if err := v.Err(); err != nil {
			return err
		}
		if len(changes) == 0 {
			out = fromRow(cur)
			return nil
		}
		if cur.Status != "disabled" && next.Status == "disabled" {
			rs, err := q.ListRegions(ctx)
			if err != nil {
				return err
			}
			left := 0
			for _, r := range rs {
				if r.CountryCode != cur.CountryCode && r.Status == "active" {
					left++
				}
			}
			if left == 0 {
				return httpx.NewError(409, httpx.CodeConflict, "At least one region must stay active.")
			}
		}
		row, err := q.UpdateRegion(ctx, db.UpdateRegionParams{CountryCode: cur.CountryCode, Name: next.Name,
			DefaultCurrency: next.DefaultCurrency, DefaultLanguage: next.DefaultLanguage, SupportedLanguages: next.SupportedLanguages,
			DefaultTimezone: next.DefaultTimezone, MeasurementSystem: next.MeasurementSystem, DateFormat: next.DateFormat,
			FirstDayOfWeek: next.FirstDayOfWeek, Status: next.Status, FoodCoverage: next.FoodCoverage, SortOrder: next.SortOrder,
			UpdatedBy: &actor})
		if err != nil {
			return err
		}
		if err := audit(ctx, q, "region", cur.CountryCode, actor, changes); err != nil {
			return err
		}
		out = fromRow(row)
		return nil
	})
	return out, err
}

// SetCurrencyEnabled turns a currency on or off. A currency that a selectable region uses by default cannot be
// disabled. Stored amounts in that currency are kept as they are.
func (s Service) SetCurrencyEnabled(ctx context.Context, actor uuid.UUID, code string, enabled bool) (Currency, error) {
	var out Currency
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		cur, err := q.GetCurrency(ctx, strings.ToUpper(code))
		if database.IsNotFound(err) {
			return httpx.ErrNotFound
		}
		if err != nil {
			return err
		}
		if cur.Enabled == enabled {
			out = currencyFromRow(cur)
			return nil
		}
		if !enabled {
			n, err := q.CountRegionsUsingCurrency(ctx, cur.Code)
			if err != nil {
				return err
			}
			if n > 0 {
				return httpx.NewError(409, httpx.CodeConflict, "A selectable region uses this currency by default.")
			}
		}
		row, err := q.SetCurrencyEnabled(ctx, db.SetCurrencyEnabledParams{Code: cur.Code, Enabled: enabled})
		if err != nil {
			return err
		}
		if err := audit(ctx, q, "currency", cur.Code, actor, map[string]change{"enabled": {From: cur.Enabled, To: enabled}}); err != nil {
			return err
		}
		out = currencyFromRow(row)
		return nil
	})
	return out, err
}

func audit(ctx context.Context, q *db.Queries, entity, key string, actor uuid.UUID, changes map[string]change) error {
	b, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	return q.InsertRegionAudit(ctx, db.InsertRegionAuditParams{Entity: entity, EntityKey: key, ActorUserID: &actor, Changes: b})
}

// Audit returns the latest changes to one region or currency.
func (s Service) Audit(ctx context.Context, entity, key string) ([]AuditEntry, error) {
	rows, err := s.Q.ListRegionAudit(ctx, db.ListRegionAuditParams{Entity: entity, EntityKey: strings.ToUpper(key), Limit: 100})
	if err != nil {
		return nil, err
	}
	out := make([]AuditEntry, 0, len(rows))
	for _, r := range rows {
		out = append(out, AuditEntry{ID: r.ID, Entity: r.Entity, EntityKey: r.EntityKey, ActorUserID: r.ActorUserID,
			Changes: r.Changes, CreatedAt: r.CreatedAt.UTC()})
	}
	return out, nil
}
