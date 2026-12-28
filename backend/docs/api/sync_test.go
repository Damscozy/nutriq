package apidocs

import (
	"bytes"
	"os"
	"testing"
)

// The canonical spec lives in packages/api-contracts; this package embeds a copy (go:embed can't leave the module).
// Run `make contracts` from the repository root after editing the spec.
func TestEmbeddedSpecMatchesContracts(t *testing.T) {
	src, err := os.ReadFile("../../../../packages/api-contracts/openapi.yaml")
	if os.IsNotExist(err) {
		t.Skip("packages/api-contracts not present (building the service on its own)")
	}
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(src, spec) {
		t.Fatal("services/api/docs/api/openapi.yaml is out of date: run `make contracts` from the repository root")
	}
}
