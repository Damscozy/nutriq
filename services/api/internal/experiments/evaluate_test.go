package experiments

import (
	"encoding/json"
	"math"
	"testing"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
)

func users(n int) []uuid.UUID {
	out := make([]uuid.UUID, n)
	for i := range out {
		out[i] = uuid.New()
	}
	return out
}

func TestBucketIsStableAndSpread(t *testing.T) {
	u := uuid.New()
	if Bucket("flag:a", u) != Bucket("flag:a", u) {
		t.Fatal("not stable")
	}
	under := 0
	for _, x := range users(10000) {
		b := Bucket("flag:a", x)
		if b < 0 || b >= 10000 {
			t.Fatalf("out of range %d", b)
		}
		if b < 2500 {
			under++
		}
	}
	if math.Abs(float64(under)-2500) > 250 {
		t.Fatalf("25%% bucket got %d of 10000", under)
	}
}

func TestEvaluateFlagRules(t *testing.T) {
	u := uuid.New()
	s := Subject{UserID: u, Country: "NG", Tier: "free", Env: "production"}
	f := db.FeatureFlag{Key: "x", Enabled: true, RolloutPercentage: 100}
	if !EvaluateFlag(f, s) {
		t.Fatal("100% on")
	}
	off := f
	off.Enabled = false
	off.AllowUserIds = []uuid.UUID{u}
	if EvaluateFlag(off, s) {
		t.Fatal("kill switch beats allow list")
	}
	deny := f
	deny.DenyUserIds = []uuid.UUID{u}
	deny.AllowUserIds = []uuid.UUID{u}
	if EvaluateFlag(deny, s) {
		t.Fatal("deny beats allow")
	}
	allow := f
	allow.RolloutPercentage = 0
	allow.Countries = []string{"GH"}
	allow.AllowUserIds = []uuid.UUID{u}
	if !EvaluateFlag(allow, s) {
		t.Fatal("allow list beats percentage and country")
	}
	env := f
	env.Environments = []string{"staging"}
	if EvaluateFlag(env, s) {
		t.Fatal("environment targeting")
	}
	tier := f
	tier.Tiers = []string{"premium"}
	if EvaluateFlag(tier, s) {
		t.Fatal("tier targeting")
	}
	zero := f
	zero.RolloutPercentage = 0
	if EvaluateFlag(zero, s) {
		t.Fatal("0% off")
	}
}

func TestPickVariantWeightsAndAllocation(t *testing.T) {
	vs, _ := json.Marshal([]Variant{{"control", 50}, {"treatment", 50}})
	e := db.Experiment{Key: "e", Variants: vs, AllocationPercentage: 50}
	counts := map[string]int{}
	enrolled := 0
	for _, u := range users(10000) {
		v, ok := PickVariant(e, Subject{UserID: u, Country: "NG", Tier: "free", Env: "test"})
		if ok {
			enrolled++
			counts[v]++
		} else if v != Control {
			t.Fatalf("not enrolled must see control, got %s", v)
		}
	}
	if math.Abs(float64(enrolled)-5000) > 300 || math.Abs(float64(counts["treatment"])-2500) > 250 {
		t.Fatalf("enrolled %d, counts %v", enrolled, counts)
	}
	e.Countries = []string{"GH"}
	if _, ok := PickVariant(e, Subject{UserID: uuid.New(), Country: "NG"}); ok {
		t.Fatal("country targeting")
	}
}
