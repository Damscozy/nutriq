// Package households links separate accounts into a household (docs/households.md).
//
// Rules that hold everywhere in this package:
//   - Profiles are never merged. Each member keeps their own targets, plans and records.
//   - Members see each other's display name and role only. A member's allergies and dietary restrictions are shown
//     to the household, and used for shared food checks, only while that member has share_food_safety turned on.
//   - Every query is scoped to the caller's own membership, so nobody can read a household they are not in.
package households

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/httpx"
)

const (
	MaxMembers     = 8
	MaxOpenInvites = 10
	InviteTTL      = 7 * 24 * time.Hour
	codeAlphabet   = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O or 1/I
	codeLength     = 10
)

var (
	ErrNoHousehold  = httpx.NewError(http.StatusNotFound, httpx.CodeNotFound, "You are not in a household.")
	ErrInHousehold  = httpx.NewError(http.StatusConflict, httpx.CodeConflict, "You are already in a household. Leave it first.")
	ErrNotAllowed   = httpx.NewError(http.StatusForbidden, httpx.CodeForbidden, "Only the household owner can do that.")
	ErrInviteDenied = httpx.NewError(http.StatusForbidden, httpx.CodeForbidden, "Only the owner or an adult can invite people.")
	ErrBadCode      = httpx.NewError(http.StatusNotFound, httpx.CodeNotFound, "That invite code is not valid or has expired.")
	ErrFull         = httpx.NewError(http.StatusConflict, httpx.CodeConflict, "This household is full.")
)

// EligibilityChecker is internal/eligibility.Checker: the same rules the rest of the app uses.
type EligibilityChecker interface {
	Check(ctx context.Context, userID uuid.UUID, fs []db.Food) (map[uuid.UUID]foods.Eligibility, error)
}

type Service struct {
	Q           *db.Queries
	Tx          database.TxRunner
	Eligibility EligibilityChecker
	Now         func() time.Time
}

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

type Allergy struct {
	Allergen   string  `json:"allergen"`
	CustomName *string `json:"custom_name"`
	Severity   string  `json:"severity"`
}

// FoodSafety is only present for members who share it (and always for the caller).
type FoodSafety struct {
	AllergyStatus string    `json:"allergy_status"`
	Allergies     []Allergy `json:"allergies"`
	Dietary       []string  `json:"dietary_restrictions"`
}

type Member struct {
	UserID          uuid.UUID   `json:"user_id"`
	DisplayName     string      `json:"display_name"`
	Role            string      `json:"role"`
	IsYou           bool        `json:"is_you"`
	ShareFoodSafety bool        `json:"share_food_safety"`
	FoodSafety      *FoodSafety `json:"food_safety"`
	JoinedAt        time.Time   `json:"joined_at"`
}

type Household struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	YourRole  string    `json:"your_role"`
	Members   []Member  `json:"members"`
	CreatedAt time.Time `json:"created_at"`
}

type Invite struct {
	ID        uuid.UUID `json:"id"`
	Role      string    `json:"role"`
	ExpiresAt time.Time `json:"expires_at"`
	CreatedAt time.Time `json:"created_at"`
	// Code is returned once, when the invite is created.
	Code string `json:"code,omitempty"`
}

type Event struct {
	Action    string          `json:"action"`
	ActorID   *uuid.UUID      `json:"actor_id"`
	SubjectID *uuid.UUID      `json:"subject_id"`
	Detail    json.RawMessage `json:"detail"`
	CreatedAt time.Time       `json:"created_at"`
}

func hashCode(code string) []byte {
	h := sha256.Sum256([]byte(normaliseCode(code)))
	return h[:]
}

func normaliseCode(code string) string {
	return strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(strings.TrimSpace(code)))
}

func newCode() (string, error) {
	b := make([]byte, codeLength)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	out := make([]byte, codeLength)
	for i, v := range b {
		out[i] = codeAlphabet[int(v)%len(codeAlphabet)] // 256 % 32 == 0, so no bias
	}
	return string(out[:5]) + "-" + string(out[5:]), nil
}

func event(ctx context.Context, q *db.Queries, hid uuid.UUID, actor uuid.UUID, subject *uuid.UUID, action string, detail map[string]any) error {
	raw := json.RawMessage(`{}`)
	if detail != nil {
		b, err := json.Marshal(detail)
		if err != nil {
			return err
		}
		raw = b
	}
	return q.InsertHouseholdEvent(ctx, db.InsertHouseholdEventParams{HouseholdID: hid, ActorID: &actor, SubjectID: subject, Action: action, Detail: raw})
}

func cleanName(v *httpx.Validator, field, s string, maxLen int) string {
	v.Check(len([]rune(strings.TrimSpace(s))) <= maxLen, field, "is too long")
	s = strings.ReplaceAll(httpx.CleanText(s, maxLen), "\n", " ")
	v.Check(s != "", field, "is required")
	return s
}

func defaultDisplayName(full string) string {
	f := strings.Fields(full)
	if len(f) == 0 {
		return "Member"
	}
	r := []rune(f[0])
	if len(r) > 40 {
		r = r[:40]
	}
	return string(r)
}

func (s Service) membership(ctx context.Context, q *db.Queries, uid uuid.UUID, lock bool) (db.HouseholdMember, error) {
	var m db.HouseholdMember
	var err error
	if lock {
		m, err = q.GetMembershipForUpdate(ctx, uid)
	} else {
		m, err = q.GetMembership(ctx, uid)
	}
	if database.IsNotFound(err) {
		return m, ErrNoHousehold
	}
	return m, err
}

// Create makes a household with the caller as owner.
func (s Service) Create(ctx context.Context, uid uuid.UUID, name string) (Household, error) {
	v := httpx.NewValidator()
	name = cleanName(v, "name", name, 60)
	if err := v.Err(); err != nil {
		return Household{}, err
	}
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		if _, err := q.GetMembership(ctx, uid); err == nil {
			return ErrInHousehold
		} else if !database.IsNotFound(err) {
			return err
		}
		full, err := q.GetUserFullName(ctx, uid)
		if err != nil {
			return err
		}
		h, err := q.CreateHousehold(ctx, db.CreateHouseholdParams{Name: name, CreatedBy: &uid})
		if err != nil {
			return err
		}
		if _, err := q.AddHouseholdMember(ctx, db.AddHouseholdMemberParams{HouseholdID: h.ID, UserID: uid, Role: "owner", DisplayName: defaultDisplayName(full)}); err != nil {
			if database.IsUniqueViolation(err) {
				return ErrInHousehold
			}
			return err
		}
		return event(ctx, q, h.ID, uid, nil, "created", nil)
	})
	if err != nil {
		return Household{}, err
	}
	return s.Get(ctx, uid)
}

// Get returns the caller's household. Food-safety details appear only for members who share them.
func (s Service) Get(ctx context.Context, uid uuid.UUID) (Household, error) {
	me, err := s.membership(ctx, s.Q, uid, false)
	if err != nil {
		return Household{}, err
	}
	h, err := s.Q.GetHousehold(ctx, me.HouseholdID)
	if err != nil {
		return Household{}, err
	}
	rows, err := s.Q.ListHouseholdMembers(ctx, h.ID)
	if err != nil {
		return Household{}, err
	}
	out := Household{ID: h.ID, Name: h.Name, YourRole: me.Role, CreatedAt: h.CreatedAt.UTC(), Members: make([]Member, 0, len(rows))}
	for _, m := range rows {
		mem := Member{UserID: m.UserID, DisplayName: m.DisplayName, Role: m.Role, IsYou: m.UserID == uid, ShareFoodSafety: m.ShareFoodSafety, JoinedAt: m.JoinedAt.UTC()}
		if m.ShareFoodSafety || m.UserID == uid {
			fs, err := s.foodSafety(ctx, m.UserID)
			if err != nil {
				return Household{}, err
			}
			mem.FoodSafety = &fs
		}
		out.Members = append(out.Members, mem)
	}
	return out, nil
}

func (s Service) foodSafety(ctx context.Context, uid uuid.UUID) (FoodSafety, error) {
	fs := FoodSafety{AllergyStatus: "unknown", Allergies: []Allergy{}, Dietary: []string{}}
	if p, err := s.Q.GetProfile(ctx, uid); err == nil {
		fs.AllergyStatus = p.AllergyStatus
	} else if !database.IsNotFound(err) {
		return fs, err
	}
	as, err := s.Q.ListAllergies(ctx, uid)
	if err != nil {
		return fs, err
	}
	for _, a := range as {
		fs.Allergies = append(fs.Allergies, Allergy{Allergen: a.Allergen, CustomName: a.CustomName, Severity: a.Severity})
	}
	ds, err := s.Q.ListDietaryRestrictions(ctx, uid)
	if err != nil {
		return fs, err
	}
	for _, d := range ds {
		fs.Dietary = append(fs.Dietary, d.Restriction)
	}
	return fs, nil
}

// Rename: owner only.
func (s Service) Rename(ctx context.Context, uid uuid.UUID, name string) (Household, error) {
	v := httpx.NewValidator()
	name = cleanName(v, "name", name, 60)
	if err := v.Err(); err != nil {
		return Household{}, err
	}
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		me, err := s.membership(ctx, q, uid, true)
		if err != nil {
			return err
		}
		if me.Role != "owner" {
			return ErrNotAllowed
		}
		if err := q.RenameHousehold(ctx, db.RenameHouseholdParams{ID: me.HouseholdID, Name: name}); err != nil {
			return err
		}
		return event(ctx, q, me.HouseholdID, uid, nil, "renamed", map[string]any{"name": name})
	})
	if err != nil {
		return Household{}, err
	}
	return s.Get(ctx, uid)
}

// UpdateSelf changes the caller's own display name and food-safety sharing. Nobody else can change these.
func (s Service) UpdateSelf(ctx context.Context, uid uuid.UUID, displayName *string, share *bool) (Household, error) {
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		me, err := s.membership(ctx, q, uid, true)
		if err != nil {
			return err
		}
		name, sharing := me.DisplayName, me.ShareFoodSafety
		v := httpx.NewValidator()
		if displayName != nil {
			name = cleanName(v, "display_name", *displayName, 40)
		}
		if err := v.Err(); err != nil {
			return err
		}
		if share != nil {
			sharing = *share
		}
		if _, err := q.UpdateMemberSelf(ctx, db.UpdateMemberSelfParams{UserID: uid, DisplayName: name, ShareFoodSafety: sharing}); err != nil {
			return err
		}
		if sharing != me.ShareFoodSafety {
			return event(ctx, q, me.HouseholdID, uid, &uid, "sharing_changed", map[string]any{"share_food_safety": sharing})
		}
		return nil
	})
	if err != nil {
		return Household{}, err
	}
	return s.Get(ctx, uid)
}

// CreateInvite returns a one-time code. Owners and adults can invite; only the owner can invite another adult.
func (s Service) CreateInvite(ctx context.Context, uid uuid.UUID, role string) (Invite, error) {
	if role == "" {
		role = "member"
	}
	v := httpx.NewValidator()
	v.Check(role == "adult" || role == "member", "role", "must be adult or member")
	if err := v.Err(); err != nil {
		return Invite{}, err
	}
	code, err := newCode()
	if err != nil {
		return Invite{}, err
	}
	var out Invite
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		me, err := s.membership(ctx, q, uid, true)
		if err != nil {
			return err
		}
		if me.Role == "member" || (role == "adult" && me.Role != "owner") {
			return ErrInviteDenied
		}
		n, err := q.CountHouseholdMembers(ctx, me.HouseholdID)
		if err != nil {
			return err
		}
		if n >= MaxMembers {
			return ErrFull
		}
		open, err := q.CountOpenHouseholdInvites(ctx, me.HouseholdID)
		if err != nil {
			return err
		}
		if open >= MaxOpenInvites {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Too many open invites. Cancel one first.")
		}
		inv, err := q.CreateHouseholdInvite(ctx, db.CreateHouseholdInviteParams{
			HouseholdID: me.HouseholdID, CodeHash: hashCode(code), Role: role, CreatedBy: &uid, ExpiresAt: s.now().Add(InviteTTL),
		})
		if err != nil {
			return err
		}
		out = Invite{ID: inv.ID, Role: inv.Role, ExpiresAt: inv.ExpiresAt.UTC(), CreatedAt: inv.CreatedAt.UTC(), Code: code}
		return event(ctx, q, me.HouseholdID, uid, nil, "invite_created", map[string]any{"role": role})
	})
	return out, err
}

// Invites lists open invites (without codes) for owners and adults.
func (s Service) Invites(ctx context.Context, uid uuid.UUID) ([]Invite, error) {
	me, err := s.membership(ctx, s.Q, uid, false)
	if err != nil {
		return nil, err
	}
	if me.Role == "member" {
		return nil, ErrInviteDenied
	}
	rows, err := s.Q.ListHouseholdInvites(ctx, me.HouseholdID)
	if err != nil {
		return nil, err
	}
	out := make([]Invite, 0, len(rows))
	for _, r := range rows {
		out = append(out, Invite{ID: r.ID, Role: r.Role, ExpiresAt: r.ExpiresAt.UTC(), CreatedAt: r.CreatedAt.UTC()})
	}
	return out, nil
}

func (s Service) RevokeInvite(ctx context.Context, uid, id uuid.UUID) error {
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		me, err := s.membership(ctx, q, uid, false)
		if err != nil {
			return err
		}
		if me.Role == "member" {
			return ErrInviteDenied
		}
		n, err := q.RevokeHouseholdInvite(ctx, db.RevokeHouseholdInviteParams{ID: id, HouseholdID: me.HouseholdID})
		if err != nil {
			return err
		}
		if n == 0 {
			return httpx.ErrNotFound
		}
		return event(ctx, q, me.HouseholdID, uid, nil, "invite_revoked", nil)
	})
}

// revokeInvitesBy ends the open invites of someone who may no longer invite people: a code they kept would let them, or
// anyone they gave it to, back in.
func revokeInvitesBy(ctx context.Context, q *db.Queries, hid, uid uuid.UUID) error {
	return q.RevokeHouseholdInvitesBy(ctx, db.RevokeHouseholdInvitesByParams{HouseholdID: hid, CreatedBy: &uid})
}

// Join accepts an invite code. Joining shares nothing: food-safety sharing starts off.
func (s Service) Join(ctx context.Context, uid uuid.UUID, code string) (Household, error) {
	v := httpx.NewValidator()
	v.Check(len(normaliseCode(code)) == codeLength, "code", "must be a 10-character invite code")
	if err := v.Err(); err != nil {
		return Household{}, err
	}
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		if _, err := q.GetMembership(ctx, uid); err == nil {
			return ErrInHousehold
		} else if !database.IsNotFound(err) {
			return err
		}
		inv, err := q.GetInviteByHashForUpdate(ctx, hashCode(code))
		if database.IsNotFound(err) {
			return ErrBadCode
		} else if err != nil {
			return err
		}
		if inv.AcceptedAt != nil || inv.RevokedAt != nil || !s.now().Before(inv.ExpiresAt) {
			return ErrBadCode
		}
		n, err := q.CountHouseholdMembers(ctx, inv.HouseholdID)
		if err != nil {
			return err
		}
		if n >= MaxMembers {
			return ErrFull
		}
		full, err := q.GetUserFullName(ctx, uid)
		if err != nil {
			return err
		}
		if _, err := q.AddHouseholdMember(ctx, db.AddHouseholdMemberParams{HouseholdID: inv.HouseholdID, UserID: uid, Role: inv.Role, DisplayName: defaultDisplayName(full)}); err != nil {
			if database.IsUniqueViolation(err) {
				return ErrInHousehold
			}
			return err
		}
		if err := q.AcceptHouseholdInvite(ctx, db.AcceptHouseholdInviteParams{ID: inv.ID, AcceptedBy: &uid}); err != nil {
			return err
		}
		return event(ctx, q, inv.HouseholdID, uid, &uid, "joined", map[string]any{"role": inv.Role})
	})
	if err != nil {
		return Household{}, err
	}
	return s.Get(ctx, uid)
}

// Leave removes the caller. An owner must hand over ownership first unless they are the last member, in which case
// the household is deleted.
func (s Service) Leave(ctx context.Context, uid uuid.UUID) error {
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		me, err := s.membership(ctx, q, uid, true)
		if err != nil {
			return err
		}
		n, err := q.CountHouseholdMembers(ctx, me.HouseholdID)
		if err != nil {
			return err
		}
		if me.Role == "owner" {
			if n > 1 {
				return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Make someone else the owner before you leave.")
			}
			return q.DeleteHousehold(ctx, me.HouseholdID)
		}
		if _, err := q.RemoveHouseholdMember(ctx, db.RemoveHouseholdMemberParams{HouseholdID: me.HouseholdID, UserID: uid}); err != nil {
			return err
		}
		if err := revokeInvitesBy(ctx, q, me.HouseholdID, uid); err != nil {
			return err
		}
		return event(ctx, q, me.HouseholdID, uid, &uid, "left", nil)
	})
}

// Delete removes the whole household (owner only). Members' own accounts and records are untouched.
func (s Service) Delete(ctx context.Context, uid uuid.UUID) error {
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		me, err := s.membership(ctx, q, uid, true)
		if err != nil {
			return err
		}
		if me.Role != "owner" {
			return ErrNotAllowed
		}
		return q.DeleteHousehold(ctx, me.HouseholdID)
	})
}

// RemoveMember: owner only, and not themselves (they use Leave).
func (s Service) RemoveMember(ctx context.Context, uid, target uuid.UUID) error {
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		me, err := s.membership(ctx, q, uid, true)
		if err != nil {
			return err
		}
		if me.Role != "owner" {
			return ErrNotAllowed
		}
		if target == uid {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Use leave or delete the household instead.")
		}
		n, err := q.RemoveHouseholdMember(ctx, db.RemoveHouseholdMemberParams{HouseholdID: me.HouseholdID, UserID: target})
		if err != nil {
			return err
		}
		if n == 0 {
			return httpx.ErrNotFound
		}
		if err := revokeInvitesBy(ctx, q, me.HouseholdID, target); err != nil {
			return err
		}
		return event(ctx, q, me.HouseholdID, uid, &target, "removed", nil)
	})
}

// SetRole: owner only. Role "owner" transfers ownership; the previous owner becomes an adult.
func (s Service) SetRole(ctx context.Context, uid, target uuid.UUID, role string) (Household, error) {
	v := httpx.NewValidator()
	v.Check(role == "owner" || role == "adult" || role == "member", "role", "must be owner, adult or member")
	if err := v.Err(); err != nil {
		return Household{}, err
	}
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		me, err := s.membership(ctx, q, uid, true)
		if err != nil {
			return err
		}
		if me.Role != "owner" {
			return ErrNotAllowed
		}
		if target == uid {
			return httpx.NewError(http.StatusConflict, httpx.CodeConflict, "Make another member the owner instead.")
		}
		other, err := q.GetMembershipForUpdate(ctx, target)
		if database.IsNotFound(err) || (err == nil && other.HouseholdID != me.HouseholdID) {
			return httpx.ErrNotFound
		} else if err != nil {
			return err
		}
		if role == "owner" {
			// Demote first: one owner per household is enforced by a unique index.
			if err := q.SetMemberRole(ctx, db.SetMemberRoleParams{HouseholdID: me.HouseholdID, UserID: uid, Role: "adult"}); err != nil {
				return err
			}
			if err := q.SetMemberRole(ctx, db.SetMemberRoleParams{HouseholdID: me.HouseholdID, UserID: target, Role: "owner"}); err != nil {
				return err
			}
			return event(ctx, q, me.HouseholdID, uid, &target, "ownership_transferred", nil)
		}
		if err := q.SetMemberRole(ctx, db.SetMemberRoleParams{HouseholdID: me.HouseholdID, UserID: target, Role: role}); err != nil {
			return err
		}
		if role == "member" {
			if err := revokeInvitesBy(ctx, q, me.HouseholdID, target); err != nil {
				return err
			}
		}
		return event(ctx, q, me.HouseholdID, uid, &target, "role_changed", map[string]any{"role": role})
	})
	if err != nil {
		return Household{}, err
	}
	return s.Get(ctx, uid)
}

func (s Service) Events(ctx context.Context, uid uuid.UUID) ([]Event, error) {
	me, err := s.membership(ctx, s.Q, uid, false)
	if err != nil {
		return nil, err
	}
	rows, err := s.Q.ListHouseholdEvents(ctx, me.HouseholdID)
	if err != nil {
		return nil, err
	}
	out := make([]Event, 0, len(rows))
	for _, r := range rows {
		out = append(out, Event{Action: r.Action, ActorID: r.ActorID, SubjectID: r.SubjectID, Detail: r.Detail, CreatedAt: r.CreatedAt.UTC()})
	}
	return out, nil
}

// MemberCheck is one member's result for a shared food check.
type MemberCheck struct {
	UserID      uuid.UUID                 `json:"user_id"`
	DisplayName string                    `json:"display_name"`
	IsYou       bool                      `json:"is_you"`
	Shared      bool                      `json:"shared"`
	Status      string                    `json:"status"` // eligibility status, or not_shared
	Reasons     []foods.EligibilityReason `json:"reasons"`
}

type FoodCheck struct {
	FoodID   uuid.UUID     `json:"food_id"`
	FoodName string        `json:"food_name"`
	Members  []MemberCheck `json:"members"`
	// Conflict is true when at least one sharing member cannot safely eat it (anything but eligible).
	Conflict bool `json:"conflict"`
	// NotShared counts members whose needs are unknown to the household; the food may still be unsafe for them.
	NotShared int `json:"not_shared"`
}

// CheckFood runs the normal eligibility rules for the caller and every member who shares food safety.
func (s Service) CheckFood(ctx context.Context, uid, foodID uuid.UUID) (FoodCheck, error) {
	me, err := s.membership(ctx, s.Q, uid, false)
	if err != nil {
		return FoodCheck{}, err
	}
	f, err := s.Q.GetFood(ctx, foodID)
	if database.IsNotFound(err) {
		return FoodCheck{}, httpx.ErrNotFound
	} else if err != nil {
		return FoodCheck{}, err
	}
	rows, err := s.Q.ListHouseholdMembers(ctx, me.HouseholdID)
	if err != nil {
		return FoodCheck{}, err
	}
	out := FoodCheck{FoodID: f.ID, FoodName: f.Name, Members: []MemberCheck{}}
	for _, m := range rows {
		mc := MemberCheck{UserID: m.UserID, DisplayName: m.DisplayName, IsYou: m.UserID == uid, Reasons: []foods.EligibilityReason{}}
		if !m.ShareFoodSafety && m.UserID != uid {
			mc.Status = "not_shared"
			out.NotShared++
			out.Members = append(out.Members, mc)
			continue
		}
		res, err := s.Eligibility.Check(ctx, m.UserID, []db.Food{f})
		if err != nil {
			return FoodCheck{}, err
		}
		e, ok := res[f.ID]
		if !ok {
			return FoodCheck{}, errors.New("households: eligibility result missing")
		}
		mc.Shared, mc.Status, mc.Reasons = true, e.Status, e.Reasons
		if e.Status != "eligible" {
			out.Conflict = true
		}
		out.Members = append(out.Members, mc)
	}
	return out, nil
}
