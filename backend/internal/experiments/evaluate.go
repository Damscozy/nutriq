// Package experiments owns feature flags and A/B experiments (Phase 11). Evaluation happens on the server for the
// authenticated user; the client never chooses its own variant. See docs/feature-flags.md and docs/experimentation.md.
package experiments

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"slices"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
)

// Control is the variant every experiment must have; users outside an experiment see it.
const Control = "control"

// Subject is what targeting rules can look at. Country and tier come from the database, never from the client.
type Subject struct {
	UserID  uuid.UUID
	Country string
	Tier    string
	Env     string
}

// Bucket maps (salt, user) to 0..9999 deterministically, so the same user always lands in the same bucket for the
// same flag or experiment, and buckets of different flags are independent.
func Bucket(salt string, uid uuid.UUID) int {
	h := sha256.New()
	h.Write([]byte(salt))
	h.Write([]byte{':'})
	h.Write(uid[:])
	sum := h.Sum(nil)
	return int(binary.BigEndian.Uint64(sum[:8]) % 10000)
}

func matches(list []string, v string) bool { return len(list) == 0 || slices.Contains(list, v) }

// EvaluateFlag applies, in order: kill switch, deny list, environment, allow list, country and tier targeting,
// then the percentage rollout.
func EvaluateFlag(f db.FeatureFlag, s Subject) bool {
	if !f.Enabled || slices.Contains(f.DenyUserIds, s.UserID) || !matches(f.Environments, s.Env) {
		return false
	}
	if slices.Contains(f.AllowUserIds, s.UserID) {
		return true
	}
	if !matches(f.Countries, s.Country) || !matches(f.Tiers, s.Tier) {
		return false
	}
	return Bucket("flag:"+f.Key, s.UserID) < int(f.RolloutPercentage)*100
}

type Variant struct {
	Key    string `json:"key"`
	Weight int    `json:"weight"`
}

func ParseVariants(raw json.RawMessage) []Variant {
	var v []Variant
	_ = json.Unmarshal(raw, &v)
	return v
}

// PickVariant decides enrolment and variant for a user who has no stored assignment yet. Users outside targeting or
// allocation are not enrolled and see control.
func PickVariant(e db.Experiment, s Subject) (variant string, enrolled bool) {
	if !matches(e.Environments, s.Env) || !matches(e.Countries, s.Country) || !matches(e.Tiers, s.Tier) {
		return Control, false
	}
	if Bucket("exp-alloc:"+e.Key, s.UserID) >= int(e.AllocationPercentage)*100 {
		return Control, false
	}
	b := Bucket("exp-variant:"+e.Key, s.UserID)
	acc := 0
	vs := ParseVariants(e.Variants)
	for _, v := range vs {
		acc += v.Weight * 100
		if b < acc {
			return v.Key, true
		}
	}
	return Control, false
}
