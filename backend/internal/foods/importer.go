package foods

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

// Import pipeline: an adapter turns an uploaded document into FoodInput records, each record is normalised,
// checked for duplicates, validated with the same rules as the admin editor and saved in its own transaction, and
// every failed or skipped record is written to food_import_errors. Jobs run in cmd/worker, never in the request.
//
// Separation of curated and imported data: an import never updates a food that it did not create (seeded or
// admin-edited records are curated), and every imported nutrient, serving and allergen names its data source.

const (
	MaxImportBytes   = 5 << 20
	MaxImportRecords = 5000
)

var ImportFormats = []string{"csv", "json"}
var ImportModes = []string{"create_only", "upsert"}

// ImportRecord is one parsed record. Problems found while parsing (bad numbers, unknown columns) are kept so the
// record is reported as failed rather than silently dropped.
type ImportRecord struct {
	Row      int
	Input    FoodInput
	Problems map[string]string
}

// ImportAdapter parses one document format.
type ImportAdapter interface {
	Parse(payload []byte) ([]ImportRecord, error)
}

func AdapterFor(format string) (ImportAdapter, error) {
	switch format {
	case "json":
		return JSONAdapter{}, nil
	case "csv":
		return CSVAdapter{}, nil
	}
	return nil, fmt.Errorf("unsupported import format %q", format)
}

// JSONAdapter reads an array of food records (the admin create body) or {"foods": [...]}.
type JSONAdapter struct{}

func (JSONAdapter) Parse(payload []byte) ([]ImportRecord, error) {
	payload = bytes.TrimSpace(payload)
	var raw []json.RawMessage
	if len(payload) > 0 && payload[0] == '{' {
		var wrap struct {
			Foods []json.RawMessage `json:"foods"`
		}
		if err := json.Unmarshal(payload, &wrap); err != nil {
			return nil, fmt.Errorf("document is not valid JSON: %w", err)
		}
		raw = wrap.Foods
	} else if err := json.Unmarshal(payload, &raw); err != nil {
		return nil, fmt.Errorf("document is not a JSON array of foods: %w", err)
	}
	out := make([]ImportRecord, 0, len(raw))
	for i, r := range raw {
		rec := ImportRecord{Row: i + 1}
		dec := json.NewDecoder(bytes.NewReader(r))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&rec.Input); err != nil {
			rec.Problems = map[string]string{"record": "is not a valid food record: " + err.Error()}
		}
		out = append(out, rec)
	}
	return out, nil
}

// CSVAdapter reads one food per row. Nutrient columns are named by nutrient code (energy_kcal, protein, ...) and hold
// the amount per 100 g unless per_quantity/per_unit say otherwise. An empty nutrient cell means "not known", never 0.
// List cells (allergens, may_contain, alternative_names, meal_roles, dietary_attributes) are separated by ";".
// Ingredient lists are not supported in CSV; use JSON for prepared foods with ingredients.
type CSVAdapter struct{}

var csvTextColumns = []string{"slug", "name", "category", "food_type", "cuisine", "country_code", "region", "preparation_method",
	"description", "allergen_status", "allergens", "may_contain", "alternative_names", "meal_roles", "dietary_attributes", "source",
	"basis", "verification_status", "source_reference", "per_quantity", "per_unit", "serving_label", "serving_quantity",
	"serving_unit", "serving_grams", "status"}

func (CSVAdapter) Parse(payload []byte) ([]ImportRecord, error) {
	r := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(payload, []byte("\xef\xbb\xbf"))))
	r.TrimLeadingSpace = true
	header, err := r.Read()
	if err != nil {
		return nil, fmt.Errorf("CSV has no header row: %w", err)
	}
	cols := map[string]int{}
	for i, h := range header {
		h = strings.ToLower(strings.TrimSpace(h))
		if _, dup := cols[h]; dup {
			return nil, fmt.Errorf("CSV header repeats column %q", h)
		}
		cols[h] = i
	}
	for _, need := range []string{"slug", "name", "category"} {
		if _, ok := cols[need]; !ok {
			return nil, fmt.Errorf("CSV header is missing the %q column", need)
		}
	}
	var out []ImportRecord
	for row := 1; ; row++ {
		fields, err := r.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			out = append(out, ImportRecord{Row: row, Problems: map[string]string{"record": "unreadable CSV row: " + err.Error()}})
			if len(out) > MaxImportRecords {
				break
			}
			continue
		}
		get := func(c string) string {
			if i, ok := cols[c]; ok && i < len(fields) {
				return strings.TrimSpace(fields[i])
			}
			return ""
		}
		out = append(out, csvRecord(row, cols, get))
	}
	return out, nil
}

func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func splitList(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ";") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func csvRecord(row int, cols map[string]int, get func(string) string) ImportRecord {
	rec := ImportRecord{Row: row, Problems: map[string]string{}}
	num := func(c string) (float64, bool) {
		s := get(c)
		if s == "" {
			return 0, false
		}
		f, err := strconv.ParseFloat(s, 64)
		if err != nil {
			rec.Problems[c] = "must be a number"
			return 0, false
		}
		return f, true
	}
	in := FoodInput{Slug: get("slug"), Name: get("name"), Category: get("category"), FoodType: get("food_type"),
		Cuisine: optional(get("cuisine")), CountryCode: optional(get("country_code")), Region: optional(get("region")),
		PreparationMethod: optional(get("preparation_method")), Description: get("description"), AllergenStatus: get("allergen_status"),
		AltNames: splitList(get("alternative_names")), MealRoles: splitList(get("meal_roles")), Status: get("status")}
	for _, a := range splitList(get("allergens")) {
		in.Allergens = append(in.Allergens, AllergenInput{Allergen: a, Presence: "contains", Source: optional(get("source"))})
	}
	for _, a := range splitList(get("may_contain")) {
		in.Allergens = append(in.Allergens, AllergenInput{Allergen: a, Presence: "may_contain", Source: optional(get("source"))})
	}
	for _, a := range splitList(get("dietary_attributes")) {
		in.DietaryAttributes = append(in.DietaryAttributes, AttributeInput{Code: a})
	}
	perQ, _ := num("per_quantity")
	codes := make([]string, 0, len(cols))
	for c := range cols {
		codes = append(codes, c)
	}
	sort.Strings(codes)
	for _, c := range codes {
		if isTextColumn(c) {
			continue
		}
		amount, ok := num(c)
		if !ok {
			continue
		}
		in.Nutrients = append(in.Nutrients, NutrientInput{Code: c, Amount: amount, PerQuantity: perQ, PerUnit: get("per_unit"),
			Basis: get("basis"), VerificationStatus: get("verification_status"), Source: get("source"), SourceReference: optional(get("source_reference"))})
	}
	if label := get("serving_label"); label != "" {
		q, _ := num("serving_quantity")
		g, _ := num("serving_grams")
		in.Servings = append(in.Servings, ServingInput{Label: label, Quantity: q, Unit: get("serving_unit"), Grams: g, IsDefault: true,
			Basis: get("basis"), VerificationStatus: get("verification_status"), Source: get("source"), SourceReference: optional(get("source_reference"))})
	}
	rec.Input = in
	if len(rec.Problems) == 0 {
		rec.Problems = nil
	}
	return rec
}

func isTextColumn(c string) bool {
	for _, t := range csvTextColumns {
		if t == c {
			return true
		}
	}
	return false
}

// Normalisation mappings applied to every imported record before validation.
var (
	foodTypeAliases = map[string]string{"prepared_meal": "prepared_food", "dish": "prepared_food", "meal": "prepared_food",
		"drink": "beverage", "beverages": "beverage", "ingredients": "ingredient"}
	allergenAliases = map[string]string{"peanuts": "peanut", "groundnut": "peanut", "groundnuts": "peanut", "tree_nuts": "tree_nut",
		"nuts": "tree_nut", "dairy": "milk", "lactose": "milk", "eggs": "egg", "crustacean": "shellfish", "crustaceans": "shellfish",
		"crayfish": "shellfish", "soya": "soy", "soybean": "soy", "gluten": "wheat_gluten", "wheat": "wheat_gluten"}
	unitAliases = map[string]string{"gram": "g", "grams": "g", "gr": "g", "milligram": "mg", "milligrams": "mg", "kilogram": "kg",
		"kilograms": "kg", "millilitre": "ml", "milliliter": "ml", "millilitres": "ml", "milliliters": "ml", "litre": "l", "liter": "l",
		"litres": "l", "liters": "l", "cups": "cup", "tablespoon": "tbsp", "tablespoons": "tbsp", "teaspoon": "tsp", "teaspoons": "tsp",
		"pieces": "piece", "pcs": "piece", "slices": "slice"}
)

func key(s string) string {
	return strings.ReplaceAll(strings.ToLower(strings.TrimSpace(s)), " ", "_")
}

func mapAlias(m map[string]string, s string) string {
	k := key(s)
	if v, ok := m[k]; ok {
		return v
	}
	return k
}

// NormaliseImport maps common spellings onto the catalogue vocabulary. It never invents values: an unknown word is
// left as it is so validation reports it.
func NormaliseImport(in *FoodInput) {
	in.Slug = strings.ToLower(strings.TrimSpace(in.Slug))
	in.Name = httpx.CleanText(in.Name, 120)
	in.Category = key(in.Category)
	if in.FoodType == "" {
		in.FoodType = "ingredient"
	}
	in.FoodType = mapAlias(foodTypeAliases, in.FoodType)
	if in.PreparationMethod != nil {
		m := key(*in.PreparationMethod)
		in.PreparationMethod = &m
	}
	if in.AllergenStatus == "" {
		// An import that lists no allergens has not shown that the food is free of them.
		in.AllergenStatus = "incomplete"
	}
	in.AllergenStatus = key(in.AllergenStatus)
	for i := range in.Allergens {
		in.Allergens[i].Allergen = mapAlias(allergenAliases, in.Allergens[i].Allergen)
		if in.Allergens[i].Presence == "" {
			in.Allergens[i].Presence = "contains"
		}
	}
	for i := range in.Nutrients {
		n := &in.Nutrients[i]
		n.Code = key(n.Code)
		n.PerUnit = mapAlias(unitAliases, n.PerUnit)
		if n.PerUnit == "" {
			n.PerUnit = "g"
		}
		n.Basis = key(n.Basis)
		n.VerificationStatus = key(n.VerificationStatus)
		if n.VerificationStatus == "" {
			// Imported values are unverified until reviewed; estimates stay estimates.
			n.VerificationStatus = "unverified"
			if n.Basis == "estimated" {
				n.VerificationStatus = "estimated"
			}
		}
	}
	for i := range in.Servings {
		s := &in.Servings[i]
		s.Unit = mapAlias(unitAliases, s.Unit)
		s.Basis = key(s.Basis)
		s.VerificationStatus = key(s.VerificationStatus)
		if s.VerificationStatus == "" {
			s.VerificationStatus = "unverified"
			if s.Basis == "estimated" {
				s.VerificationStatus = "estimated"
			}
		}
	}
	for i := range in.MealRoles {
		in.MealRoles[i] = key(in.MealRoles[i])
	}
}

// ImportOutcome counts what a job did.
type ImportOutcome struct {
	Total, Created, Updated, Skipped, Failed int
}

type importIssue struct {
	Record  int
	Slug    string
	Outcome string
	Field   string
	Message string
}

// Importer runs queued import jobs.
type Importer struct {
	Q  *db.Queries
	Tx database.TxRunner
}

// RunNext claims and processes one queued job. It returns false when the queue is empty.
func (im Importer) RunNext(ctx context.Context) (bool, error) {
	job, err := im.Q.ClaimImportJob(ctx)
	if database.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	payload := ""
	if job.Payload != nil {
		payload = *job.Payload
	}
	out, issues, runErr := im.Process(ctx, job.ID, job.Format, job.Mode, []byte(payload), job.CreatedBy)
	status := "completed"
	var msg *string
	if runErr != nil {
		status = "failed"
		m := runErr.Error()
		msg = &m
	}
	for _, is := range issues {
		if err := im.Q.InsertImportError(ctx, db.InsertImportErrorParams{JobID: job.ID, Record: int32(is.Record), Slug: optional(is.Slug),
			Outcome: is.Outcome, Field: optional(is.Field), Message: is.Message}); err != nil {
			return true, err
		}
	}
	if err := im.Q.FinishImportJob(ctx, db.FinishImportJobParams{ID: job.ID, Status: status, Total: int32(out.Total), Created: int32(out.Created),
		Updated: int32(out.Updated), Skipped: int32(out.Skipped), Failed: int32(out.Failed), Error: msg}); err != nil {
		return true, err
	}
	summary, _ := json.Marshal(map[string]any{"status": status, "total": out.Total, "created": out.Created, "updated": out.Updated,
		"skipped": out.Skipped, "failed": out.Failed})
	jobKey := job.ID.String()
	if err := im.Q.InsertFoodAudit(ctx, db.InsertFoodAuditParams{ActorUserID: job.CreatedBy, Action: "import", Changes: summary,
		Entity: "import", EntityKey: &jobKey}); err != nil {
		return true, err
	}
	slog.InfoContext(ctx, "food import finished", "job_id", job.ID, "status", status, "total", out.Total, "created", out.Created,
		"updated", out.Updated, "skipped", out.Skipped, "failed", out.Failed)
	return true, nil
}

// Process parses and applies one document. A parse error fails the whole job; record problems are reported per record.
func (im Importer) Process(ctx context.Context, jobID uuid.UUID, format, mode string, payload []byte, actor *uuid.UUID) (ImportOutcome, []importIssue, error) {
	var out ImportOutcome
	var issues []importIssue
	adapter, err := AdapterFor(format)
	if err != nil {
		return out, nil, err
	}
	recs, err := adapter.Parse(payload)
	if err != nil {
		return out, nil, err
	}
	if len(recs) > MaxImportRecords {
		return out, nil, fmt.Errorf("document has more than %d records; split it into smaller files", MaxImportRecords)
	}
	out.Total = len(recs)
	fail := func(rec ImportRecord, outcome string, fields map[string]string) {
		if outcome == "failed" {
			out.Failed++
		} else {
			out.Skipped++
		}
		keys := make([]string, 0, len(fields))
		for k := range fields {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			issues = append(issues, importIssue{Record: rec.Row, Slug: rec.Input.Slug, Outcome: outcome, Field: k, Message: fields[k]})
		}
	}
	seenSlug := map[string]int{}
	seenName := map[string]int{}
	for _, rec := range recs {
		if ctx.Err() != nil {
			return out, issues, ctx.Err()
		}
		if rec.Problems != nil {
			fail(rec, "failed", rec.Problems)
			continue
		}
		NormaliseImport(&rec.Input)
		// Duplicates inside the file: the same slug twice, or the same name, category, preparation and region.
		if first, ok := seenSlug[rec.Input.Slug]; ok && rec.Input.Slug != "" {
			fail(rec, "failed", map[string]string{"slug": fmt.Sprintf("duplicates record %d in this file", first)})
			continue
		}
		nameKey := strings.Join([]string{strings.ToLower(rec.Input.Name), rec.Input.Category, deref(rec.Input.PreparationMethod), deref(rec.Input.Region)}, "|")
		if first, ok := seenName[nameKey]; ok {
			fail(rec, "failed", map[string]string{"name": fmt.Sprintf("record %d has the same name, category, preparation method and region; give distinct foods distinct names", first)})
			continue
		}
		seenSlug[rec.Input.Slug] = rec.Row
		seenName[nameKey] = rec.Row

		var created bool
		err := im.Tx.InTx(ctx, func(q *db.Queries) error {
			var id *uuid.UUID
			existing, err := q.GetFoodBySlug(ctx, rec.Input.Slug)
			switch {
			case err == nil:
				if mode == "create_only" {
					return errSkip{"slug", "a food with this slug already exists (create_only mode)"}
				}
				imported, err := q.WasCreatedByImport(ctx, existing.ID)
				if err != nil {
					return err
				}
				if !imported {
					return errSkip{"slug", "matches a curated food; imports never overwrite curated records, edit it in the catalogue admin instead"}
				}
				id = &existing.ID
			case database.IsNotFound(err):
			default:
				return err
			}
			if dup, err := q.FindSameNameFood(ctx, db.FindSameNameFoodParams{Name: rec.Input.Name, Category: rec.Input.Category, Slug: rec.Input.Slug,
				PreparationMethod: rec.Input.PreparationMethod, Region: rec.Input.Region}); err == nil {
				return errSkip{"name", fmt.Sprintf("looks like a duplicate of the existing food %q (same name, category, preparation method and region)", dup)}
			} else if !database.IsNotFound(err) {
				return err
			}
			rec.Input.Normalise()
			l, err := LoadLookups(ctx, q)
			if err != nil {
				return err
			}
			if err := rec.Input.Validate(l); err != nil {
				return err
			}
			action := "import_update"
			if id == nil {
				action, created = "import_create", true
			}
			_, err = Save(ctx, q, l, id, rec.Input, actor, action)
			return err
		})
		var skip errSkip
		var herr *httpx.Error
		switch {
		case err == nil && created:
			out.Created++
		case err == nil:
			out.Updated++
		case errors.As(err, &skip):
			fail(rec, "skipped", map[string]string{skip.field: skip.msg})
		case errors.As(err, &herr) && herr.Details != nil:
			fail(rec, "failed", herr.Details)
		default:
			// Unexpected database errors are logged without the record contents and reported generically.
			slog.ErrorContext(ctx, "food import record failed", "job_id", jobID, "record", rec.Row, "err", err)
			fail(rec, "failed", map[string]string{"record": "could not be saved"})
		}
	}
	return out, issues, nil
}

type errSkip struct{ field, msg string }

func (e errSkip) Error() string { return e.msg }

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// ImportJob processes queued imports every 15 seconds (and requeues jobs left running by a crashed worker).
func (im Importer) Tick(ctx context.Context) error {
	if n, err := im.Q.RequeueStaleImports(ctx); err != nil {
		return err
	} else if n > 0 {
		slog.WarnContext(ctx, "requeued stale food imports", "count", n)
	}
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		ran, err := im.RunNext(ctx)
		if err != nil || !ran {
			return err
		}
	}
	return nil
}
