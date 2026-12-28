// Package tracking owns daily-life tracking: hydration, weight and progress summaries, reminder settings and
// push devices. Meal and hydration reminders are scheduled on the device; the server stores settings only.
package tracking

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/mealplans"
	"github.com/nutriq/backend/internal/nutrition"
	"github.com/nutriq/backend/internal/profiles"
)

type Service struct {
	Q        *db.Queries
	Profiles profiles.Service
	Plans    mealplans.Service
	Now      func() time.Time
}

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s Service) location(ctx context.Context, userID uuid.UUID) *time.Location {
	if p, err := s.Q.GetProfile(ctx, userID); err == nil {
		if loc, err := time.LoadLocation(p.Timezone); err == nil {
			return loc
		}
	}
	return time.UTC
}

// dayBounds returns [start, end) of a calendar date in the user's timezone.
func dayBounds(date time.Time, loc *time.Location) (time.Time, time.Time) {
	y, m, d := date.Date()
	start := time.Date(y, m, d, 0, 0, 0, 0, loc)
	return start, start.AddDate(0, 0, 1)
}

func parseDateParam(v, field string, fallback time.Time) (time.Time, error) {
	if v == "" {
		return fallback, nil
	}
	d, ok := httpx.ParseDate(v)
	if !ok {
		return time.Time{}, httpx.Validation(map[string]string{field: "must be a date (YYYY-MM-DD)"})
	}
	return d, nil
}

// ---------- Hydration ----------

type HydrationEntry struct {
	ID       uuid.UUID `json:"id"`
	ClientID uuid.UUID `json:"client_id"`
	AmountMl int32     `json:"amount_ml"`
	LoggedAt time.Time `json:"logged_at"`
}

type HydrationDay struct {
	Date     string           `json:"date"`
	TargetMl int              `json:"target_ml"`
	TotalMl  int              `json:"total_ml"`
	Entries  []HydrationEntry `json:"entries"`
}

func toEntry(e db.HydrationEntry) HydrationEntry {
	return HydrationEntry{ID: e.ID, ClientID: e.ClientID, AmountMl: e.AmountMl, LoggedAt: e.LoggedAt.UTC()}
}

func (s Service) targetMl(ctx context.Context, userID uuid.UUID) (int, error) {
	t, err := s.Profiles.Targets(ctx, userID)
	if err != nil {
		return 0, err
	}
	return t.WaterMl, nil
}

func (s Service) HydrationDay(ctx context.Context, userID uuid.UUID, dateParam string) (HydrationDay, error) {
	loc := s.location(ctx, userID)
	date, err := parseDateParam(dateParam, "date", mealplans.Today(s.now(), loc))
	if err != nil {
		return HydrationDay{}, err
	}
	from, to := dayBounds(date, loc)
	var rows []db.HydrationEntry
	var target int
	err = database.Together(s.Q,
		database.Into(&rows, func() ([]db.HydrationEntry, error) {
			return s.Q.ListHydrationEntries(ctx, db.ListHydrationEntriesParams{UserID: userID, FromTs: from, ToTs: to})
		}),
		database.Into(&target, func() (int, error) { return s.targetMl(ctx, userID) }))
	if err != nil {
		return HydrationDay{}, err
	}
	out := HydrationDay{Date: date.Format(time.DateOnly), TargetMl: target, Entries: []HydrationEntry{}}
	for _, r := range rows {
		out.Entries = append(out.Entries, toEntry(r))
		out.TotalMl += int(r.AmountMl)
	}
	return out, nil
}

type HydrationInput struct {
	ClientID uuid.UUID `json:"client_id"`
	AmountMl int32     `json:"amount_ml"`
	LoggedAt time.Time `json:"logged_at"`
}

// AddHydration is idempotent by client_id: a replay returns the stored entry with created=false.
func (s Service) AddHydration(ctx context.Context, userID uuid.UUID, in HydrationInput) (HydrationEntry, bool, error) {
	v := httpx.NewValidator()
	v.Check(in.ClientID != uuid.Nil, "client_id", "is required")
	v.Check(in.AmountMl >= 10 && in.AmountMl <= 3000, "amount_ml", "must be between 10 and 3000 ml")
	v.Check(!in.LoggedAt.IsZero(), "logged_at", "is required")
	v.Check(in.LoggedAt.Before(s.now().Add(5*time.Minute)), "logged_at", "cannot be in the future")
	if err := v.Err(); err != nil {
		return HydrationEntry{}, false, err
	}
	row, err := s.Q.CreateHydrationEntry(ctx, db.CreateHydrationEntryParams{UserID: userID, ClientID: in.ClientID, AmountMl: in.AmountMl, LoggedAt: in.LoggedAt})
	if err == nil {
		return toEntry(row), true, nil
	}
	if !database.IsNotFound(err) { // ON CONFLICT DO NOTHING returns no row
		return HydrationEntry{}, false, err
	}
	row, err = s.Q.GetHydrationEntryByClientID(ctx, db.GetHydrationEntryByClientIDParams{UserID: userID, ClientID: in.ClientID})
	return toEntry(row), false, err
}

func (s Service) DeleteHydration(ctx context.Context, userID, id uuid.UUID) error {
	n, err := s.Q.DeleteHydrationEntry(ctx, db.DeleteHydrationEntryParams{ID: id, UserID: userID})
	if err == nil && n == 0 {
		return httpx.ErrNotFound
	}
	return err
}

type HydrationPoint struct {
	Date     string `json:"date"`
	TotalMl  int    `json:"total_ml"`
	TargetMl int    `json:"target_ml"`
}

func (s Service) dailyWater(ctx context.Context, userID uuid.UUID, from, to time.Time, loc *time.Location) (map[string]int, error) {
	start, _ := dayBounds(from, loc)
	_, end := dayBounds(to, loc)
	rows, err := s.Q.ListHydrationEntries(ctx, db.ListHydrationEntriesParams{UserID: userID, FromTs: start, ToTs: end})
	if err != nil {
		return nil, err
	}
	out := map[string]int{}
	for _, r := range rows {
		out[r.LoggedAt.In(loc).Format(time.DateOnly)] += int(r.AmountMl)
	}
	return out, nil
}

func rangeParams(fromP, toP string, maxDays int, today time.Time) (time.Time, time.Time, error) {
	to, err := parseDateParam(toP, "to", today)
	if err != nil {
		return time.Time{}, time.Time{}, err
	}
	from, err := parseDateParam(fromP, "from", to.AddDate(0, 0, -6))
	if err != nil {
		return time.Time{}, time.Time{}, err
	}
	if to.Before(from) || to.Sub(from) > time.Duration(maxDays-1)*24*time.Hour {
		return time.Time{}, time.Time{}, httpx.Validation(map[string]string{"to": fmt.Sprintf("must be on or after from, at most %d days later", maxDays)})
	}
	return from, to, nil
}

func (s Service) HydrationHistory(ctx context.Context, userID uuid.UUID, fromP, toP string) ([]HydrationPoint, error) {
	loc := s.location(ctx, userID)
	from, to, err := rangeParams(fromP, toP, 93, mealplans.Today(s.now(), loc))
	if err != nil {
		return nil, err
	}
	water, err := s.dailyWater(ctx, userID, from, to, loc)
	if err != nil {
		return nil, err
	}
	target, err := s.targetMl(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := []HydrationPoint{}
	for d := from; !d.After(to); d = d.AddDate(0, 0, 1) {
		k := d.Format(time.DateOnly)
		out = append(out, HydrationPoint{Date: k, TotalMl: water[k], TargetMl: target})
	}
	return out, nil
}

func (s Service) HydrationRecommendation(ctx context.Context, userID uuid.UUID) (nutrition.Hydration, error) {
	p, err := s.Q.GetProfile(ctx, userID)
	if err != nil && !database.IsNotFound(err) {
		return nutrition.Hydration{}, err
	}
	if err != nil || p.WeightKg == nil {
		return nutrition.Hydration{}, httpx.Validation(map[string]string{"profile": "Add your weight to get a personalised water guideline."})
	}
	activity := ""
	if p.ActivityLevel != nil {
		activity = *p.ActivityLevel
	}
	return nutrition.HydrationRecommendation(*p.WeightKg, activity), nil
}

func (s Service) SetHydrationTarget(ctx context.Context, userID uuid.UUID, target int) (int, error) {
	if target < 500 || target > 6000 {
		return 0, httpx.Validation(map[string]string{"target_ml": "must be between 500 and 6000 ml"})
	}
	raw, _ := json.Marshal(map[string]int{"hydration_target_ml": target})
	res, err := s.Profiles.Apply(ctx, userID, []profiles.Update{{Section: profiles.SecSettings, Raw: raw}}, profiles.SourceProfile, false)
	if err != nil {
		return 0, err
	}
	return int(*res.Profile.HydrationTargetMl), nil
}

// ---------- Weight & progress ----------

type WeightEntry struct {
	ID         uuid.UUID `json:"id"`
	WeightKg   float64   `json:"weight_kg"`
	RecordedAt time.Time `json:"recorded_at"`
	Note       *string   `json:"note"`
}

func toWeight(w db.BodyMeasurement) WeightEntry {
	return WeightEntry{ID: w.ID, WeightKg: w.WeightKg, RecordedAt: w.RecordedAt.UTC(), Note: w.Note}
}

type WeightInput struct {
	ClientID   uuid.UUID `json:"client_id"`
	WeightKg   float64   `json:"weight_kg"`
	RecordedAt time.Time `json:"recorded_at"`
	Note       *string   `json:"note"`
}

// AddWeight is idempotent by client_id. The newest entry also updates the profile weight (and so targets).
func (s Service) AddWeight(ctx context.Context, userID uuid.UUID, in WeightInput) (WeightEntry, bool, error) {
	v := httpx.NewValidator()
	v.Check(in.ClientID != uuid.Nil, "client_id", "is required")
	v.Check(in.WeightKg >= 20 && in.WeightKg <= 400, "weight_kg", "must be between 20 and 400 kg")
	v.Check(!in.RecordedAt.IsZero(), "recorded_at", "is required")
	v.Check(in.RecordedAt.Before(s.now().Add(5*time.Minute)), "recorded_at", "cannot be in the future")
	if err := v.Err(); err != nil {
		return WeightEntry{}, false, err
	}
	if in.Note != nil {
		n := httpx.CleanText(*in.Note, 200)
		in.Note = &n
		if n == "" {
			in.Note = nil
		}
	}
	kg := nutrition.Round1(in.WeightKg)
	row, err := s.Q.CreateWeightEntry(ctx, db.CreateWeightEntryParams{UserID: userID, ClientID: in.ClientID, WeightKg: kg, RecordedAt: in.RecordedAt, Note: in.Note})
	if database.IsNotFound(err) {
		row, err = s.Q.GetWeightEntryByClientID(ctx, db.GetWeightEntryByClientIDParams{UserID: userID, ClientID: in.ClientID})
		return toWeight(row), false, err
	}
	if err != nil {
		return WeightEntry{}, false, err
	}
	// Only the most recent entry updates the profile (back-filled entries do not).
	if latest, err := s.Q.LatestLoggedWeight(ctx, userID); err == nil && latest.ID == row.ID {
		// The log row is already the measurement history entry, so update the profile snapshot directly.
		if err := s.Q.SetProfileWeight(ctx, db.SetProfileWeightParams{UserID: userID, WeightKg: &kg}); err != nil {
			return WeightEntry{}, false, err
		}
	}
	return toWeight(row), true, nil
}

func (s Service) Weights(ctx context.Context, userID uuid.UUID, fromP, toP string) ([]WeightEntry, error) {
	loc := s.location(ctx, userID)
	today := mealplans.Today(s.now(), loc)
	to, err := parseDateParam(toP, "to", today)
	if err != nil {
		return nil, err
	}
	from, err := parseDateParam(fromP, "from", to.AddDate(0, -3, 0))
	if err != nil {
		return nil, err
	}
	start, _ := dayBounds(from, loc)
	_, end := dayBounds(to, loc)
	rows, err := s.Q.ListWeightEntries(ctx, db.ListWeightEntriesParams{UserID: userID, FromTs: start, ToTs: end})
	if err != nil {
		return nil, err
	}
	out := []WeightEntry{}
	for _, r := range rows {
		out = append(out, toWeight(r))
	}
	return out, nil
}

func (s Service) DeleteWeight(ctx context.Context, userID, id uuid.UUID) error {
	n, err := s.Q.DeleteWeightEntry(ctx, db.DeleteWeightEntryParams{ID: id, UserID: userID})
	if err == nil && n == 0 {
		return httpx.ErrNotFound
	}
	return err
}

type ProgressDay struct {
	Date          string           `json:"date"`
	MealsPlanned  int32            `json:"meals_planned"`
	MealsComplete int32            `json:"meals_completed"`
	MealsSkipped  int32            `json:"meals_skipped"`
	Consumed      nutrition.Macros `json:"consumed"`
	WaterMl       int              `json:"water_ml"`
	WaterTargetMl int              `json:"water_target_ml"`
}

type ProgressSummary struct {
	Period string `json:"period"`
	From   string `json:"from"`
	To     string `json:"to"`
	Weight struct {
		StartKg   *float64 `json:"start_kg"`
		CurrentKg *float64 `json:"current_kg"`
		TargetKg  *float64 `json:"target_kg"`
		ChangeKg  *float64 `json:"change_kg"`
	} `json:"weight"`
	Adherence struct {
		Planned   int32   `json:"planned"`
		Completed int32   `json:"completed"`
		Skipped   int32   `json:"skipped"`
		Rate      float64 `json:"rate"`
	} `json:"adherence"`
	Hydration struct {
		AverageMl     int `json:"average_ml"`
		DaysTargetMet int `json:"days_target_met"`
	} `json:"hydration"`
	Averages nutrition.Macros `json:"averages"`
	Days     []ProgressDay    `json:"days"`
}

func (s Service) Summary(ctx context.Context, userID uuid.UUID, period, endP string) (ProgressSummary, error) {
	if period == "" {
		period = "week"
	}
	if period != "week" && period != "month" {
		return ProgressSummary{}, httpx.Validation(map[string]string{"period": "must be week or month"})
	}
	loc := s.location(ctx, userID)
	end, err := parseDateParam(endP, "end", mealplans.Today(s.now(), loc))
	if err != nil {
		return ProgressSummary{}, err
	}
	days := 7
	if period == "month" {
		days = 30
	}
	from := end.AddDate(0, 0, -(days - 1))
	out := ProgressSummary{Period: period, From: from.Format(time.DateOnly), To: end.Format(time.DateOnly), Days: []ProgressDay{}}

	start, _ := dayBounds(from, loc)
	_, endTs := dayBounds(end, loc)
	var stats []db.MealStatsInRangeRow
	consumed := map[string]nutrition.Macros{}
	var water map[string]int
	var target int
	err = database.Together(s.Q,
		database.Into(&stats, func() ([]db.MealStatsInRangeRow, error) {
			return s.Q.MealStatsInRange(ctx, db.MealStatsInRangeParams{UserID: userID, FromDate: from, ToDate: end})
		}),
		func() error {
			completed, err := s.Q.ListCompletedMealsInRange(ctx, db.ListCompletedMealsInRangeParams{UserID: userID, FromDate: from, ToDate: end})
			if err != nil || len(completed) == 0 {
				return err
			}
			meals, err := s.Plans.MealsByRows(ctx, userID, completed)
			for _, m := range meals {
				consumed[m.Date] = consumed[m.Date].Add(m.Totals)
			}
			return err
		},
		database.Into(&water, func() (map[string]int, error) { return s.dailyWater(ctx, userID, from, end, loc) }),
		database.Into(&target, func() (int, error) { return s.targetMl(ctx, userID) }),
		func() error {
			s.weights(ctx, &out, userID, start, endTs)
			return nil
		})
	if err != nil {
		return out, err
	}
	statByDate := map[string]db.MealStatsInRangeRow{}
	for _, r := range stats {
		statByDate[r.Date.Format(time.DateOnly)] = r
	}
	var sum nutrition.Macros
	trackedDays, waterTotal := 0, 0
	for d := from; !d.After(end); d = d.AddDate(0, 0, 1) {
		k := d.Format(time.DateOnly)
		st := statByDate[k]
		day := ProgressDay{Date: k, MealsPlanned: st.Planned, MealsComplete: st.Completed, MealsSkipped: st.Skipped,
			Consumed: consumed[k].Rounded(), WaterMl: water[k], WaterTargetMl: target}
		out.Days = append(out.Days, day)
		out.Adherence.Planned += st.Planned
		out.Adherence.Completed += st.Completed
		out.Adherence.Skipped += st.Skipped
		if st.Completed > 0 {
			trackedDays++
			sum = sum.Add(consumed[k])
		}
		waterTotal += water[k]
		if target > 0 && water[k] >= target {
			out.Hydration.DaysTargetMet++
		}
	}
	if out.Adherence.Planned > 0 {
		out.Adherence.Rate = math.Round(float64(out.Adherence.Completed)/float64(out.Adherence.Planned)*100) / 100
	}
	if trackedDays > 0 {
		out.Averages = sum.Scale(1 / float64(trackedDays)).Rounded()
	}
	out.Hydration.AverageMl = waterTotal / days

	return out, nil
}

// weights fills the progress weight: the last entry before the period (or the first inside it) against the latest entry
// up to its end.
func (s Service) weights(ctx context.Context, out *ProgressSummary, userID uuid.UUID, start, end time.Time) {
	if w, err := s.Q.LatestWeightBefore(ctx, db.LatestWeightBeforeParams{UserID: userID, RecordedAt: end}); err == nil {
		out.Weight.CurrentKg = &w.WeightKg
	}
	if w, err := s.Q.LatestWeightBefore(ctx, db.LatestWeightBeforeParams{UserID: userID, RecordedAt: start}); err == nil {
		out.Weight.StartKg = &w.WeightKg
	} else if rows, err := s.Q.ListWeightEntries(ctx, db.ListWeightEntriesParams{UserID: userID, FromTs: start, ToTs: end}); err == nil && len(rows) > 0 {
		out.Weight.StartKg = &rows[0].WeightKg
	}
	if out.Weight.StartKg != nil && out.Weight.CurrentKg != nil {
		c := nutrition.Round1(*out.Weight.CurrentKg - *out.Weight.StartKg)
		out.Weight.ChangeKg = &c
	}
	if p, err := s.Q.GetProfile(ctx, userID); err == nil {
		out.Weight.TargetKg = p.TargetWeightKg
	}
}

// ---------- Reminder settings & devices ----------

type Window struct {
	Start string `json:"start"`
	End   string `json:"end"`
}

type ReminderSettings struct {
	MealRemindersEnabled   bool            `json:"meal_reminders_enabled"`
	SlotEnabled            map[string]bool `json:"slot_enabled"`
	LeadMinutes            int             `json:"lead_minutes"`
	MissedMealEnabled      bool            `json:"missed_meal_enabled"`
	MissedMealDelayMinutes int             `json:"missed_meal_delay_minutes"`
	SnoozeMinutes          int             `json:"snooze_minutes"`
	QuietHours             struct {
		Enabled bool   `json:"enabled"`
		Start   string `json:"start"`
		End     string `json:"end"`
	} `json:"quiet_hours"`
	HydrationRemindersEnabled bool   `json:"hydration_reminders_enabled"`
	HydrationIntervalMinutes  int    `json:"hydration_interval_minutes"`
	HydrationWindow           Window `json:"hydration_window"`
	Voice                     struct {
		Enabled  bool    `json:"enabled"`
		Rate     float64 `json:"rate"`
		Pitch    float64 `json:"pitch"`
		Language string  `json:"language"`
	} `json:"voice"`
	UpdatedAt *time.Time `json:"updated_at,omitempty"`
}

var mealSlots = []string{"breakfast", "morning_snack", "lunch", "afternoon_snack", "dinner", "custom"}

// DefaultReminderSettings: meal reminders on, voice off (opt-in), quiet hours 22:00–06:30.
func DefaultReminderSettings() ReminderSettings {
	r := ReminderSettings{MealRemindersEnabled: true, SlotEnabled: map[string]bool{}, LeadMinutes: 10, MissedMealEnabled: true,
		MissedMealDelayMinutes: 60, SnoozeMinutes: 10, HydrationRemindersEnabled: false, HydrationIntervalMinutes: 120,
		HydrationWindow: Window{"08:00", "20:00"}}
	for _, s := range mealSlots {
		r.SlotEnabled[s] = true
	}
	r.QuietHours.Enabled, r.QuietHours.Start, r.QuietHours.End = true, "22:00", "06:30"
	r.Voice.Rate, r.Voice.Pitch, r.Voice.Language = 1.0, 1.0, "en-NG"
	return r
}

func (r ReminderSettings) validate() error {
	v := httpx.NewValidator()
	for k := range r.SlotEnabled {
		v.Check(slices.Contains(mealSlots, k), "slot_enabled", "contains an unknown meal slot")
	}
	v.Check(r.LeadMinutes >= 0 && r.LeadMinutes <= 60, "lead_minutes", "must be between 0 and 60")
	v.Check(r.MissedMealDelayMinutes >= 15 && r.MissedMealDelayMinutes <= 180, "missed_meal_delay_minutes", "must be between 15 and 180")
	v.Check(r.SnoozeMinutes >= 5 && r.SnoozeMinutes <= 60, "snooze_minutes", "must be between 5 and 60")
	v.Check(httpx.IsClock(r.QuietHours.Start) && httpx.IsClock(r.QuietHours.End), "quiet_hours", "start and end must be HH:MM")
	v.Check(r.HydrationIntervalMinutes >= 30 && r.HydrationIntervalMinutes <= 240, "hydration_interval_minutes", "must be between 30 and 240")
	v.Check(httpx.IsClock(r.HydrationWindow.Start) && httpx.IsClock(r.HydrationWindow.End) && r.HydrationWindow.Start < r.HydrationWindow.End,
		"hydration_window", "start and end must be HH:MM with start before end")
	v.Check(r.Voice.Rate >= 0.5 && r.Voice.Rate <= 2, "voice.rate", "must be between 0.5 and 2.0")
	v.Check(r.Voice.Pitch >= 0.5 && r.Voice.Pitch <= 2, "voice.pitch", "must be between 0.5 and 2.0")
	v.Check(r.Voice.Language != "" && len(r.Voice.Language) <= 20, "voice.language", "must be a language tag such as en-NG")
	return v.Err()
}

func (s Service) Reminders(ctx context.Context, userID uuid.UUID) (ReminderSettings, error) {
	row, err := s.Q.GetReminderSettings(ctx, userID)
	if database.IsNotFound(err) {
		return DefaultReminderSettings(), nil
	}
	if err != nil {
		return ReminderSettings{}, err
	}
	out := DefaultReminderSettings()
	_ = json.Unmarshal(row.Settings, &out)
	t := row.UpdatedAt.UTC()
	out.UpdatedAt = &t
	return out, nil
}

func (s Service) PutReminders(ctx context.Context, userID uuid.UUID, in ReminderSettings) (ReminderSettings, error) {
	if in.SlotEnabled == nil {
		in.SlotEnabled = DefaultReminderSettings().SlotEnabled
	}
	if err := in.validate(); err != nil {
		return ReminderSettings{}, err
	}
	in.UpdatedAt = nil
	raw, _ := json.Marshal(in)
	row, err := s.Q.UpsertReminderSettings(ctx, db.UpsertReminderSettingsParams{UserID: userID, Settings: raw})
	if err != nil {
		return ReminderSettings{}, err
	}
	t := row.UpdatedAt.UTC()
	in.UpdatedAt = &t
	return in, nil
}

type DeviceInput struct {
	PushToken string `json:"push_token"`
	Platform  string `json:"platform"`
	Timezone  string `json:"timezone"`
}

func (s Service) RegisterDevice(ctx context.Context, userID uuid.UUID, in DeviceInput) error {
	v := httpx.NewValidator()
	v.Check(len(in.PushToken) >= 10 && len(in.PushToken) <= 300 && !strings.ContainsAny(in.PushToken, " \n"), "push_token", "is not a valid push token")
	v.Check(in.Platform == "ios" || in.Platform == "android", "platform", "must be ios or android")
	_, tzErr := time.LoadLocation(in.Timezone)
	v.Check(in.Timezone != "" && tzErr == nil, "timezone", "must be an IANA timezone")
	if err := v.Err(); err != nil {
		return err
	}
	return s.Q.UpsertDevice(ctx, db.UpsertDeviceParams{PushToken: in.PushToken, UserID: userID, Platform: in.Platform, Timezone: in.Timezone})
}

func (s Service) UnregisterDevice(ctx context.Context, userID uuid.UUID, token string) error {
	return s.Q.DeleteDevice(ctx, db.DeleteDeviceParams{PushToken: token, UserID: userID})
}
