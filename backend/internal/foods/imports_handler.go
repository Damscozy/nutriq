package foods

import (
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type importBody struct {
	Format   string  `json:"format"`
	Mode     string  `json:"mode"`
	Filename *string `json:"filename"`
	Content  string  `json:"content"`
}

// ImportJobOut is an import report. Errors lists every failed or skipped record (only on GET of one job).
type ImportJobOut struct {
	ID         uuid.UUID        `json:"id"`
	Format     string           `json:"format"`
	Mode       string           `json:"mode"`
	Filename   *string          `json:"filename"`
	Status     string           `json:"status"`
	Total      int32            `json:"total"`
	Created    int32            `json:"created"`
	Updated    int32            `json:"updated"`
	Skipped    int32            `json:"skipped"`
	Failed     int32            `json:"failed"`
	Error      *string          `json:"error"`
	CreatedAt  time.Time        `json:"created_at"`
	StartedAt  *time.Time       `json:"started_at"`
	FinishedAt *time.Time       `json:"finished_at"`
	Errors     []ImportErrorOut `json:"errors,omitempty"`
}

type ImportErrorOut struct {
	Record  int32   `json:"record"`
	Slug    *string `json:"slug"`
	Outcome string  `json:"outcome"`
	Field   *string `json:"field"`
	Message string  `json:"message"`
}

func jobOut(j db.GetImportJobRow) ImportJobOut {
	return ImportJobOut{ID: j.ID, Format: j.Format, Mode: j.Mode, Filename: j.Filename, Status: j.Status, Total: j.Total, Created: j.Created,
		Updated: j.Updated, Skipped: j.Skipped, Failed: j.Failed, Error: j.Error, CreatedAt: j.CreatedAt, StartedAt: j.StartedAt, FinishedAt: j.FinishedAt}
}

// importCreate queues an import. The document is parsed up front only to reject unreadable files early; records are
// validated and saved by the worker.
func (h AdminHandler) importCreate(w http.ResponseWriter, r *http.Request) {
	var b importBody
	if err := httpx.DecodeLimit(w, r, &b, MaxImportBytes+64<<10); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if b.Mode == "" {
		b.Mode = "create_only"
	}
	v := httpx.NewValidator()
	v.Check(slices.Contains(ImportFormats, b.Format), "format", "must be csv or json")
	v.Check(slices.Contains(ImportModes, b.Mode), "mode", "must be create_only or upsert")
	v.Check(b.Content != "", "content", "is required")
	v.Check(len(b.Content) <= MaxImportBytes, "content", "must be at most 5 MB")
	if b.Filename != nil {
		name := httpx.CleanText(*b.Filename, 200)
		b.Filename = &name
	}
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	adapter, _ := AdapterFor(b.Format)
	recs, err := adapter.Parse([]byte(b.Content))
	if err != nil {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"content": err.Error()}))
		return
	}
	if len(recs) == 0 {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"content": "contains no records"}))
		return
	}
	if len(recs) > MaxImportRecords {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"content": "has more than " + strconv.Itoa(MaxImportRecords) + " records"}))
		return
	}
	ctx := r.Context()
	actor := middleware.MustUserID(ctx)
	j, err := h.S.Q.CreateImportJob(ctx, db.CreateImportJobParams{CreatedBy: &actor, Format: b.Format, Mode: b.Mode, Filename: b.Filename, Payload: &b.Content})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusAccepted, jobOut(db.GetImportJobRow(j)))
}

func (h AdminHandler) importList(w http.ResponseWriter, r *http.Request) {
	rows, err := h.S.Q.ListImportJobs(r.Context(), 50)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]ImportJobOut, 0, len(rows))
	for _, j := range rows {
		out = append(out, jobOut(db.GetImportJobRow(j)))
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h AdminHandler) importGet(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	ctx := r.Context()
	j, err := h.S.Q.GetImportJob(ctx, id)
	if err != nil {
		if database.IsNotFound(err) {
			err = httpx.ErrNotFound
		}
		httpx.Fail(w, r, err)
		return
	}
	es, err := h.S.Q.ListImportErrors(ctx, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := jobOut(j)
	out.Errors = make([]ImportErrorOut, 0, len(es))
	for _, e := range es {
		out.Errors = append(out.Errors, ImportErrorOut{Record: e.Record, Slug: e.Slug, Outcome: e.Outcome, Field: e.Field, Message: e.Message})
	}
	httpx.JSON(w, http.StatusOK, out)
}
