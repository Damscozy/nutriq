package productanalytics

import (
	"context"
	"time"

	"github.com/nutriq/backend/internal/database/db"
)

const (
	// visitGap ends a visit: nothing was opened for this long.
	visitGap = 30 * time.Minute
	// nowWindow is how recent a person's latest screen must be to count as open now.
	nowWindow = 10 * time.Minute
	// onboardingSteps matches TOTAL_STEPS in the app.
	onboardingSteps = 9
)

type ScreenNow struct {
	Screen string `json:"screen"`
	People int64  `json:"people"`
}

type ScreenStat struct {
	Screen string `json:"screen"`
	People int64  `json:"people"`
	Views  int64  `json:"views"`
	// Visits is how many finished visits opened this screen, and Exits how many of them ended on it.
	Visits int64 `json:"visits"`
	Exits  int64 `json:"exits"`
}

type StepReach struct {
	Step   int   `json:"step"`
	People int64 `json:"people"`
}

type AccountSteps struct {
	Created   int64 `json:"created"`
	Verified  int64 `json:"verified"`
	Onboarded int64 `json:"onboarded"`
	Planned   int64 `json:"planned"`
}

type Screens struct {
	From       string       `json:"from"`
	To         string       `json:"to"`
	NowMinutes int          `json:"now_minutes"`
	Now        []ScreenNow  `json:"now"`
	Screens    []ScreenStat `json:"screens"`
	Accounts   AccountSteps `json:"accounts"`
	// Onboarding is how many people opened each step or a later one. Finished is how many completed it.
	Onboarding         []StepReach `json:"onboarding"`
	OnboardingFinished int64       `json:"onboarding_finished"`
}

// Screens reports where people are now, which screens they use and where their visits end.
func (s Service) Screens(ctx context.Context, r Range) (Screens, error) {
	now := s.now().UTC()
	out, err := reuse(ctx, s.Reports, "screens", r, func(ctx context.Context) (Screens, error) { return s.screenUse(ctx, r, now) })
	if err != nil {
		return out, err
	}
	out.NowMinutes, out.Now = int(nowWindow.Minutes()), []ScreenNow{}
	open, err := s.Q.ScreensNow(ctx, now.Add(-nowWindow))
	if err != nil {
		return out, err
	}
	for _, x := range open {
		out.Now = append(out.Now, ScreenNow(x))
	}
	return out, nil
}

func (s Service) screenUse(ctx context.Context, r Range, now time.Time) (Screens, error) {
	out := Screens{From: day(r.From), To: day(r.To), Screens: []ScreenStat{}, Onboarding: []StepReach{}}
	stats, err := s.Q.ScreenStats(ctx, db.ScreenStatsParams{FromTs: r.From, ToTs: r.endExclusive(), EndedBefore: now.Add(-visitGap)})
	if err != nil {
		return out, err
	}
	for _, x := range stats {
		out.Screens = append(out.Screens, ScreenStat(x))
	}
	a, err := s.Q.AccountSteps(ctx, db.AccountStepsParams{FromTs: r.From, ToTs: r.endExclusive()})
	if err != nil {
		return out, err
	}
	out.Accounts = AccountSteps(a)
	reach, err := s.Q.OnboardingReach(ctx, db.OnboardingReachParams{FromTs: r.From, ToTs: r.endExclusive()})
	if err != nil {
		return out, err
	}
	var steps [onboardingSteps + 1]int64
	for _, x := range reach {
		if x.Step == 0 {
			out.OnboardingFinished = x.People
			x.Step = onboardingSteps // finishing means every step was reached
		}
		for i := 1; i <= min(int(x.Step), onboardingSteps); i++ {
			steps[i] += x.People
		}
	}
	for i := 1; i <= onboardingSteps; i++ {
		out.Onboarding = append(out.Onboarding, StepReach{Step: i, People: steps[i]})
	}
	return out, nil
}
