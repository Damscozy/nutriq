// Package feedback owns user feedback (ratings, comments, issues, feature requests, screenshots) and food
// correction reports (Phase 11). A food correction never changes catalogue data: the catalogue team reviews it and
// makes any change through the audited admin catalogue endpoints. See docs/user-feedback.md.
package feedback

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/jpeg"
	"image/png"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/notifications/email"
	"github.com/nutriq/backend/internal/notifications/mailer"
)

var (
	kinds            = []string{"rating", "comment", "issue", "feature_request", "food_correction"}
	areas            = []string{"general", "onboarding", "meal_plans", "foods", "tracking", "hydration", "progress", "assistant", "subscriptions", "notifications", "account"}
	correctionFields = []string{"name", "nutrition", "serving_size", "allergens", "ingredients", "category", "price", "image", "other"}
	statuses         = []string{"new", "in_review", "resolved", "dismissed"}
	priorities       = []string{"low", "normal", "high"}
	platforms        = []string{"ios", "android", "web"}
)

const (
	DailyLimit        = 20
	MaxAttachments    = 3
	MaxAttachmentSize = 3 << 20
	maxPixels         = 4096 * 4096
)

type Correction struct {
	Field          string  `json:"field"`
	SuggestedValue string  `json:"suggested_value"`
	Source         *string `json:"source"`
}

type Input struct {
	Kind       string      `json:"kind"`
	Rating     *int16      `json:"rating"`
	Area       string      `json:"area"`
	Message    string      `json:"message"`
	FoodID     *uuid.UUID  `json:"food_id"`
	Correction *Correction `json:"correction"`
	Platform   *string     `json:"platform"`
	AppVersion *string     `json:"app_version"`
	Screen     *string     `json:"screen"`
}

type Attachment struct {
	ID          uuid.UUID `json:"id"`
	ContentType string    `json:"content_type"`
	SizeBytes   int32     `json:"size_bytes"`
	Width       int32     `json:"width"`
	Height      int32     `json:"height"`
	CreatedAt   time.Time `json:"created_at"`
}

// Item is what the submitter sees; admins get the same plus triage details.
type Item struct {
	ID             uuid.UUID    `json:"id"`
	Kind           string       `json:"kind"`
	Rating         *int16       `json:"rating"`
	Area           string       `json:"area"`
	Message        string       `json:"message"`
	FoodID         *uuid.UUID   `json:"food_id"`
	FoodName       *string      `json:"food_name,omitempty"`
	Correction     *Correction  `json:"correction"`
	Platform       *string      `json:"platform"`
	AppVersion     *string      `json:"app_version"`
	Screen         *string      `json:"screen"`
	Status         string       `json:"status"`
	ResolutionNote *string      `json:"resolution_note"`
	ResolvedAt     *time.Time   `json:"resolved_at"`
	CreatedAt      time.Time    `json:"created_at"`
	Attachments    []Attachment `json:"attachments,omitempty"`
	// Admin only.
	UserID          *uuid.UUID `json:"user_id,omitempty"`
	Priority        string     `json:"priority,omitempty"`
	AttachmentCount *int32     `json:"attachment_count,omitempty"`
}

func fromRow(f db.Feedback) Item {
	it := Item{ID: f.ID, Kind: f.Kind, Rating: f.Rating, Area: f.Area, Message: f.Message, FoodID: f.FoodID, Platform: f.Platform,
		AppVersion: f.AppVersion, Screen: f.Screen, Status: f.Status, ResolutionNote: f.ResolutionNote, ResolvedAt: f.ResolvedAt,
		CreatedAt: f.CreatedAt.UTC()}
	if len(f.Correction) > 0 {
		var c Correction
		if json.Unmarshal(f.Correction, &c) == nil {
			it.Correction = &c
		}
	}
	return it
}

func cleanPtr(p *string, max int) *string {
	if p == nil {
		return nil
	}
	s := httpx.CleanText(*p, max)
	if s == "" {
		return nil
	}
	return &s
}

type Service struct {
	Q      *db.Queries
	Tx     database.TxRunner
	Mailer mailer.Mailer
}

// email tells the author about their message. The message is saved by now, so a failure is only logged.
func (s Service) email(ctx context.Context, uid uuid.UUID, build func(name string) email.Email) {
	u, err := s.Q.GetUserByID(ctx, uid)
	if err == nil {
		err = s.Mailer.Send(ctx, build(u.FirstName).To(u.Email))
	}
	if err != nil {
		slog.ErrorContext(ctx, "feedback email failed", "err", err)
	}
}

// Submit validates and stores feedback from the authenticated user (at most DailyLimit a day).
func (s Service) Submit(ctx context.Context, uid uuid.UUID, in Input) (Item, error) {
	in.Message = strings.TrimSpace(httpx.CleanText(in.Message, 2000))
	if in.Area == "" {
		in.Area = "general"
		if in.Kind == "food_correction" {
			in.Area = "foods"
		}
	}
	in.AppVersion, in.Screen = cleanPtr(in.AppVersion, 32), cleanPtr(in.Screen, 64)
	v := httpx.NewValidator()
	v.Check(slices.Contains(kinds, in.Kind), "kind", "must be rating, comment, issue, feature_request or food_correction")
	v.Check(slices.Contains(areas, in.Area), "area", "is not a known app area")
	v.Check(in.Platform == nil || slices.Contains(platforms, *in.Platform), "platform", "must be ios, android or web")
	switch in.Kind {
	case "rating":
		v.Check(in.Rating != nil && *in.Rating >= 1 && *in.Rating <= 5, "rating", "must be 1 to 5")
	default:
		v.Check(in.Rating == nil, "rating", "is only for kind rating")
		if in.Kind != "food_correction" {
			v.Check(len(in.Message) >= 3, "message", "is required")
		}
	}
	var corr []byte
	if in.Kind == "food_correction" {
		v.Check(in.FoodID != nil, "food_id", "is required for a food correction")
		v.Check(in.Correction != nil, "correction", "is required for a food correction")
		if in.Correction != nil {
			c := *in.Correction
			c.SuggestedValue = httpx.CleanText(c.SuggestedValue, 500)
			c.Source = cleanPtr(c.Source, 300)
			v.Check(slices.Contains(correctionFields, c.Field), "correction.field", "is not a known food field")
			v.Check(c.SuggestedValue != "" || len(in.Message) >= 3, "correction.suggested_value", "describe what is wrong or the correct value")
			corr, _ = json.Marshal(c)
		}
		if in.FoodID != nil && v.Valid() {
			ok, err := s.Q.FoodExists(ctx, *in.FoodID)
			if err != nil {
				return Item{}, err
			}
			v.Check(ok, "food_id", "is not a food in the catalogue")
		}
	} else {
		v.Check(in.Correction == nil, "correction", "is only for kind food_correction")
		v.Check(in.FoodID == nil || in.Kind == "issue", "food_id", "is only for food corrections and issues")
	}
	if err := v.Err(); err != nil {
		return Item{}, err
	}
	n, err := s.Q.CountRecentFeedback(ctx, uid)
	if err != nil {
		return Item{}, err
	}
	if n >= DailyLimit {
		return Item{}, httpx.NewError(http.StatusTooManyRequests, httpx.CodeRateLimited, "You have sent a lot of feedback today. Please try again tomorrow.")
	}
	row, err := s.Q.InsertFeedback(ctx, db.InsertFeedbackParams{UserID: uid, Kind: in.Kind, Rating: in.Rating, Area: in.Area,
		Message: in.Message, FoodID: in.FoodID, Correction: corr, Platform: in.Platform, AppVersion: in.AppVersion, Screen: in.Screen})
	if err != nil {
		return Item{}, err
	}
	if in.Kind == "issue" { // the kind that asks for help; ratings and ideas get no email
		s.email(ctx, uid, func(name string) email.Email { return email.SupportReceived(name, row.Message) })
	}
	it := fromRow(row)
	it.Attachments = []Attachment{}
	return it, nil
}

func (s Service) ListOwn(ctx context.Context, uid uuid.UUID) ([]Item, error) {
	rows, err := s.Q.ListOwnFeedback(ctx, uid)
	out := make([]Item, 0, len(rows))
	for _, r := range rows {
		out = append(out, fromRow(r))
	}
	return out, err
}

func (s Service) attachments(ctx context.Context, id uuid.UUID) ([]Attachment, error) {
	rows, err := s.Q.ListFeedbackAttachments(ctx, id)
	out := make([]Attachment, 0, len(rows))
	for _, a := range rows {
		out = append(out, Attachment{ID: a.ID, ContentType: a.ContentType, SizeBytes: a.SizeBytes, Width: a.Width, Height: a.Height,
			CreatedAt: a.CreatedAt.UTC()})
	}
	return out, err
}

func (s Service) GetOwn(ctx context.Context, uid, id uuid.UUID) (Item, error) {
	f, err := s.Q.GetOwnFeedback(ctx, db.GetOwnFeedbackParams{ID: id, UserID: uid})
	if database.IsNotFound(err) {
		return Item{}, httpx.ErrNotFound
	}
	if err != nil {
		return Item{}, err
	}
	it := fromRow(f)
	it.Attachments, err = s.attachments(ctx, id)
	return it, err
}

type AttachmentInput struct {
	ContentType string `json:"content_type"`
	DataBase64  string `json:"data_base64"`
}

var decoding = make(chan struct{}, 1)

// Attach adds a screenshot to the user's own feedback. The image is decoded and re-encoded, which drops any
// metadata (EXIF location, device details) and rejects anything that is not really a PNG or JPEG.
func (s Service) Attach(ctx context.Context, uid, id uuid.UUID, in AttachmentInput) (Attachment, error) {
	f, err := s.Q.GetOwnFeedback(ctx, db.GetOwnFeedbackParams{ID: id, UserID: uid})
	if database.IsNotFound(err) {
		return Attachment{}, httpx.ErrNotFound
	}
	if err != nil {
		return Attachment{}, err
	}
	if f.Status != "new" {
		return Attachment{}, httpx.NewError(http.StatusConflict, httpx.CodeConflict, "This feedback is already being reviewed.")
	}
	raw, err := base64.StdEncoding.DecodeString(in.DataBase64)
	v := httpx.NewValidator()
	v.Check(in.ContentType == "image/png" || in.ContentType == "image/jpeg", "content_type", "must be image/png or image/jpeg")
	v.Check(err == nil && len(raw) > 0, "data_base64", "must be base64 image data")
	v.Check(len(raw) <= MaxAttachmentSize, "data_base64", "image must be 3 MB or smaller")
	if err := v.Err(); err != nil {
		return Attachment{}, err
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil || (format != "png" && format != "jpeg") || cfg.Width*cfg.Height > maxPixels {
		return Attachment{}, httpx.Validation(map[string]string{"data_base64": "must be a PNG or JPEG screenshot up to 4096x4096"})
	}
	// A 3 MB file can unpack to over 100 MB of pixels, so only one is unpacked at a time.
	select {
	case decoding <- struct{}{}:
		defer func() { <-decoding }()
	case <-ctx.Done():
		return Attachment{}, ctx.Err()
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return Attachment{}, httpx.Validation(map[string]string{"data_base64": "could not read the image"})
	}
	var buf bytes.Buffer
	ct := "image/png"
	if format == "jpeg" {
		ct = "image/jpeg"
		err = jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85})
	} else {
		err = png.Encode(&buf, img)
	}
	if err != nil {
		return Attachment{}, err
	}
	if buf.Len() > MaxAttachmentSize {
		return Attachment{}, httpx.Validation(map[string]string{"data_base64": "image must be 3 MB or smaller"})
	}
	n, err := s.Q.CountFeedbackAttachments(ctx, id)
	if err != nil {
		return Attachment{}, err
	}
	if n >= MaxAttachments {
		return Attachment{}, httpx.Validation(map[string]string{"data_base64": "at most 3 screenshots per feedback"})
	}
	a, err := s.Q.InsertFeedbackAttachment(ctx, db.InsertFeedbackAttachmentParams{FeedbackID: id, ContentType: ct, SizeBytes: int32(buf.Len()),
		Width: int32(cfg.Width), Height: int32(cfg.Height), Data: buf.Bytes()})
	if err != nil {
		return Attachment{}, err
	}
	return Attachment{ID: a.ID, ContentType: a.ContentType, SizeBytes: a.SizeBytes, Width: a.Width, Height: a.Height, CreatedAt: a.CreatedAt.UTC()}, nil
}

// ---------- admin inbox ----------

type InboxFilter struct {
	Status *string
	Kind   *string
	FoodID *uuid.UUID
	Before *time.Time
	Limit  int32
}

type Inbox struct {
	Items      []Item  `json:"items"`
	NextBefore *string `json:"next_before"`
}

func (s Service) Inbox(ctx context.Context, f InboxFilter) (Inbox, error) {
	if f.Limit <= 0 || f.Limit > 100 {
		f.Limit = 50
	}
	rows, err := s.Q.ListFeedbackInbox(ctx, db.ListFeedbackInboxParams{Status: f.Status, Kind: f.Kind, FoodID: f.FoodID, Before: f.Before, Lim: f.Limit})
	if err != nil {
		return Inbox{}, err
	}
	out := Inbox{Items: []Item{}}
	for _, r := range rows {
		it := fromRow(db.Feedback{ID: r.ID, UserID: r.UserID, Kind: r.Kind, Rating: r.Rating, Area: r.Area, Message: r.Message,
			FoodID: r.FoodID, Correction: r.Correction, Platform: r.Platform, AppVersion: r.AppVersion, Screen: r.Screen, Status: r.Status,
			Priority: r.Priority, ResolutionNote: r.ResolutionNote, ResolvedAt: r.ResolvedAt, CreatedAt: r.CreatedAt})
		uid, cnt := r.UserID, r.AttachmentCount
		it.UserID, it.Priority, it.AttachmentCount, it.FoodName = &uid, r.Priority, &cnt, r.FoodName
		out.Items = append(out.Items, it)
	}
	if len(rows) == int(f.Limit) {
		s := rows[len(rows)-1].CreatedAt.UTC().Format(time.RFC3339Nano)
		out.NextBefore = &s
	}
	return out, nil
}

type Event struct {
	ActorUserID *uuid.UUID      `json:"actor_user_id"`
	Changes     json.RawMessage `json:"changes"`
	CreatedAt   time.Time       `json:"created_at"`
}

type AdminItem struct {
	Item
	Events []Event `json:"events"`
}

func (s Service) AdminGet(ctx context.Context, id uuid.UUID) (AdminItem, error) {
	f, err := s.Q.GetFeedback(ctx, id)
	if database.IsNotFound(err) {
		return AdminItem{}, httpx.ErrNotFound
	}
	if err != nil {
		return AdminItem{}, err
	}
	it := fromRow(f)
	uid := f.UserID
	it.UserID, it.Priority = &uid, f.Priority
	if it.Attachments, err = s.attachments(ctx, id); err != nil {
		return AdminItem{}, err
	}
	evs, err := s.Q.ListFeedbackEvents(ctx, id)
	out := AdminItem{Item: it, Events: []Event{}}
	for _, e := range evs {
		out.Events = append(out.Events, Event{ActorUserID: e.ActorUserID, Changes: e.Changes, CreatedAt: e.CreatedAt.UTC()})
	}
	return out, err
}

type TriageInput struct {
	Status         *string `json:"status"`
	Priority       *string `json:"priority"`
	ResolutionNote *string `json:"resolution_note"`
}

// Triage changes status, priority or the resolution note shown to the user. It never touches catalogue data.
func (s Service) Triage(ctx context.Context, actor, id uuid.UUID, in TriageInput) (AdminItem, error) {
	var answered *db.Feedback // set when the user has a new reply to read
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		f, err := q.GetFeedback(ctx, id)
		if database.IsNotFound(err) {
			return httpx.ErrNotFound
		}
		if err != nil {
			return err
		}
		next := f
		changes := map[string]any{}
		if in.Status != nil && *in.Status != f.Status {
			next.Status = *in.Status
			changes["status"] = map[string]string{"from": f.Status, "to": *in.Status}
		}
		if in.Priority != nil && *in.Priority != f.Priority {
			next.Priority = *in.Priority
			changes["priority"] = map[string]string{"from": f.Priority, "to": *in.Priority}
		}
		if in.ResolutionNote != nil {
			next.ResolutionNote = cleanPtr(in.ResolutionNote, 2000)
			changes["resolution_note"] = "updated"
			if next.ResolutionNote != nil && (f.ResolutionNote == nil || *f.ResolutionNote != *next.ResolutionNote) {
				answered = &next
			}
		}
		v := httpx.NewValidator()
		v.Check(slices.Contains(statuses, next.Status), "status", "must be new, in_review, resolved or dismissed")
		v.Check(slices.Contains(priorities, next.Priority), "priority", "must be low, normal or high")
		if err := v.Err(); err != nil {
			return err
		}
		if len(changes) == 0 {
			return nil
		}
		done := next.Status == "resolved" || next.Status == "dismissed"
		if done && next.ResolvedAt == nil {
			now := time.Now().UTC()
			next.ResolvedAt, next.ResolvedBy = &now, &actor
		} else if !done {
			next.ResolvedAt, next.ResolvedBy = nil, nil
		}
		if _, err := q.UpdateFeedbackTriage(ctx, db.UpdateFeedbackTriageParams{ID: id, Status: next.Status, Priority: next.Priority,
			ResolutionNote: next.ResolutionNote, ResolvedBy: next.ResolvedBy, ResolvedAt: next.ResolvedAt}); err != nil {
			return err
		}
		b, _ := json.Marshal(changes)
		return q.InsertFeedbackEvent(ctx, db.InsertFeedbackEventParams{FeedbackID: id, ActorUserID: &actor, Changes: b})
	})
	if err != nil {
		return AdminItem{}, err
	}
	if answered != nil {
		s.email(ctx, answered.UserID, func(name string) email.Email {
			return email.SupportReply(name, answered.Message, *answered.ResolutionNote)
		})
	}
	return s.AdminGet(ctx, id)
}

type Summary struct {
	Counts        map[string]map[string]int64 `json:"counts"`
	AverageRating *float64                    `json:"average_rating_90d"`
	Ratings       int64                       `json:"ratings_90d"`
}

func (s Service) Summary(ctx context.Context) (Summary, error) {
	out := Summary{Counts: map[string]map[string]int64{}}
	rows, err := s.Q.FeedbackSummary(ctx)
	if err != nil {
		return out, err
	}
	for _, r := range rows {
		if out.Counts[r.Kind] == nil {
			out.Counts[r.Kind] = map[string]int64{}
		}
		out.Counts[r.Kind][r.Status] = r.N
	}
	avg, err := s.Q.AverageRating(ctx)
	if err != nil {
		return out, err
	}
	out.Ratings = avg.N
	if avg.N > 0 {
		a := avg.Avg
		out.AverageRating = &a
	}
	return out, nil
}

func (s Service) AttachmentData(ctx context.Context, feedbackID, id uuid.UUID) (db.FeedbackAttachment, error) {
	a, err := s.Q.GetFeedbackAttachment(ctx, db.GetFeedbackAttachmentParams{ID: id, FeedbackID: feedbackID})
	if database.IsNotFound(err) {
		return a, httpx.ErrNotFound
	}
	return a, err
}
