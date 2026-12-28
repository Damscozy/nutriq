// Package onboarding runs the 9-step profile setup. Each step is saved straight into the user's profile tables
// (PUT /onboarding/step/{n}), so progress survives app restarts and device changes. onboarding_progress records
// which steps are done, where to resume and an optional client draft of the step the user is on.
package onboarding

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/auth"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
	"github.com/nutriq/backend/internal/nutrition"
	"github.com/nutriq/backend/internal/profiles"
)

const (
	TotalSteps = 9
	ReviewStep = 9
)

// StepSections maps steps 1-8 to profile sections. Step 6 saves restrictions and allergies together; step 9 is
// the review.
var StepSections = map[int][]string{
	1: {profiles.SecPersonal},
	2: {profiles.SecMeasurements},
	3: {profiles.SecGoals},
	4: {profiles.SecActivity},
	5: {profiles.SecPreferences},
	6: {profiles.SecRestrictions, profiles.SecAllergies},
	7: {profiles.SecMealRoutine},
	8: {profiles.SecBudget},
}

type State struct {
	CurrentStep    int32            `json:"current_step"`
	CompletedSteps []int16          `json:"completed_steps"`
	Completed      bool             `json:"completed"`
	Data           json.RawMessage  `json:"data"`
	Profile        profiles.Profile `json:"profile"`
	UpdatedAt      time.Time        `json:"updated_at"`
}

type CompleteResponse struct {
	User    auth.User         `json:"user"`
	Profile profiles.Profile  `json:"profile"`
	Targets nutrition.Targets `json:"targets"`
}

type Service struct {
	Q        *db.Queries
	Tx       database.TxRunner
	Profiles profiles.Service
	Now      func() time.Time
}

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s Service) Get(ctx context.Context, userID uuid.UUID) (State, error) {
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return State{}, err
	}
	p, err := s.Profiles.Get(ctx, userID)
	if err != nil {
		return State{}, err
	}
	st := State{CurrentStep: 1, CompletedSteps: []int16{}, Completed: u.OnboardingCompleted, Data: json.RawMessage(`{}`),
		Profile: p, UpdatedAt: u.CreatedAt.UTC()}
	row, err := s.Q.GetOnboardingProgress(ctx, userID)
	if err != nil {
		if database.IsNotFound(err) {
			return st, nil
		}
		return State{}, err
	}
	st.CurrentStep, st.CompletedSteps, st.Data, st.UpdatedAt = row.CurrentStep, row.CompletedSteps, row.Data, row.UpdatedAt.UTC()
	return st, nil
}

func (s Service) progress(ctx context.Context, userID uuid.UUID) (db.OnboardingProgress, error) {
	row, err := s.Q.GetOnboardingProgress(ctx, userID)
	if database.IsNotFound(err) {
		return db.OnboardingProgress{UserID: userID, CurrentStep: 1, CompletedSteps: []int16{}, Data: json.RawMessage(`{}`)}, nil
	}
	return row, err
}

// SaveProgress records where the user is and an optional draft of unsaved answers (resume support).
func (s Service) SaveProgress(ctx context.Context, userID uuid.UUID, step int32, data json.RawMessage) (State, error) {
	v := httpx.NewValidator()
	v.Check(step >= 1 && step <= TotalSteps, "current_step", "must be between 1 and 9")
	if len(data) == 0 || string(data) == "null" {
		data = json.RawMessage(`{}`)
	}
	var obj map[string]any
	v.Check(json.Unmarshal(data, &obj) == nil && obj != nil, "data", "must be a JSON object")
	v.Check(len(data) <= 32<<10, "data", "is too large")
	if err := v.Err(); err != nil {
		return State{}, err
	}
	cur, err := s.progress(ctx, userID)
	if err != nil {
		return State{}, err
	}
	if _, err := s.Q.UpsertOnboardingProgress(ctx, db.UpsertOnboardingProgressParams{UserID: userID, CurrentStep: step,
		CompletedSteps: cur.CompletedSteps, Data: data}); err != nil {
		return State{}, err
	}
	return s.Get(ctx, userID)
}

// SaveStep validates one step's answers, writes them to the profile, marks the step complete and moves the resume
// point to the next step. An empty object skips an optional step (measurements, budget) without clearing anything.
func (s Service) SaveStep(ctx context.Context, userID uuid.UUID, step int, raw json.RawMessage) (State, error) {
	if step < 1 || step > TotalSteps {
		return State{}, httpx.NewError(http.StatusNotFound, httpx.CodeNotFound, "Onboarding has steps 1 to 9.")
	}
	if step != ReviewStep {
		updates, err := splitStep(step, raw)
		if err != nil {
			return State{}, err
		}
		if _, err := s.Profiles.Apply(ctx, userID, updates, profiles.SourceOnboarding, len(updates) > 1); err != nil {
			return State{}, err
		}
	}
	cur, err := s.progress(ctx, userID)
	if err != nil {
		return State{}, err
	}
	done := cur.CompletedSteps
	if !slices.Contains(done, int16(step)) {
		done = append(slices.Clone(done), int16(step))
		slices.Sort(done)
	}
	next := int32(min(step+1, TotalSteps))
	if _, err := s.Q.UpsertOnboardingProgress(ctx, db.UpsertOnboardingProgressParams{UserID: userID, CurrentStep: next,
		CompletedSteps: done, Data: json.RawMessage(`{}`)}); err != nil {
		return State{}, err
	}
	return s.Get(ctx, userID)
}

// splitStep turns a step body into section updates. Step 6 carries two sections in one object.
func splitStep(step int, raw json.RawMessage) ([]profiles.Update, error) {
	names := StepSections[step]
	if len(names) == 1 {
		return []profiles.Update{{Section: names[0], Raw: raw}}, nil
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		return nil, httpx.Validation(map[string]string{"body": "must be a JSON object"})
	}
	restr := map[string]json.RawMessage{}
	allergy := map[string]json.RawMessage{}
	for k, v := range fields {
		switch k {
		case "dietary_restrictions":
			restr[k] = v
		case "allergy_status", "allergies":
			allergy[k] = v
		default:
			return nil, httpx.Validation(map[string]string{k: "is not a recognised field"})
		}
	}
	if _, ok := allergy["allergy_status"]; !ok {
		return nil, httpx.Validation(map[string]string{"allergies.allergy_status": "is required: choose whether you have food allergies"})
	}
	rb, _ := json.Marshal(restr)
	ab, _ := json.Marshal(allergy)
	return []profiles.Update{{Section: profiles.SecRestrictions, Raw: rb}, {Section: profiles.SecAllergies, Raw: ab}}, nil
}

// Complete checks that the facts needed for safe, personalised suggestions are present and marks onboarding done.
// It never generates a plan: that requires the user's explicit confirmation via /meal-plans/generate.
func (s Service) Complete(ctx context.Context, userID uuid.UUID) (CompleteResponse, error) {
	p, err := s.Profiles.Get(ctx, userID)
	if err != nil {
		return CompleteResponse{}, err
	}
	v := httpx.NewValidator()
	v.Check(p.FullName != "", "full_name", "is required (step 1)")
	v.Check(p.Goal != nil, "goal", "is required (step 3)")
	v.Check(p.ActivityLevel != nil, "activity_level", "is required (step 4)")
	// An empty allergy list is not proof of no allergies: the user must answer explicitly.
	v.Check(p.AllergyStatus != "unknown", "allergy_status", "tell us whether you have food allergies (step 6)")
	if err := v.Err(); err != nil {
		return CompleteResponse{}, err
	}
	var out CompleteResponse
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		if err := s.Profiles.MarkOnboardingComplete(ctx, q, userID); err != nil {
			return err
		}
		u, err := q.SetOnboardingCompleted(ctx, userID)
		if err != nil {
			return err
		}
		cur, err := q.GetOnboardingProgress(ctx, userID)
		done := []int16{}
		if err == nil {
			done = cur.CompletedSteps
		} else if !database.IsNotFound(err) {
			return err
		}
		if !slices.Contains(done, ReviewStep) {
			done = append(slices.Clone(done), ReviewStep)
		}
		if _, err := q.UpsertOnboardingProgress(ctx, db.UpsertOnboardingProgressParams{UserID: userID, CurrentStep: ReviewStep,
			CompletedSteps: done, Data: json.RawMessage(`{}`)}); err != nil {
			return err
		}
		out.User = auth.ToUser(u)
		return nil
	})
	if err != nil {
		return CompleteResponse{}, err
	}
	if out.Profile, err = s.Profiles.Get(ctx, userID); err != nil {
		return CompleteResponse{}, err
	}
	out.Targets, err = s.Profiles.Targets(ctx, userID)
	return out, err
}

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Get("/onboarding", h.get)
	r.Put("/onboarding/progress", h.progress)
	r.Put("/onboarding/step/{step}", h.step)
	r.Post("/onboarding/complete", h.complete)
}

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	st, err := h.S.Get(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

func (h Handler) progress(w http.ResponseWriter, r *http.Request) {
	var in struct {
		CurrentStep int32           `json:"current_step"`
		Data        json.RawMessage `json:"data"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	st, err := h.S.SaveProgress(r.Context(), middleware.MustUserID(r.Context()), in.CurrentStep, in.Data)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

func (h Handler) step(w http.ResponseWriter, r *http.Request) {
	n, err := strconv.Atoi(chi.URLParam(r, "step"))
	if err != nil {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	body, err := profiles.ReadBody(w, r)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	st, err := h.S.SaveStep(r.Context(), middleware.MustUserID(r.Context()), n, body)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

func (h Handler) complete(w http.ResponseWriter, r *http.Request) {
	res, err := h.S.Complete(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}
