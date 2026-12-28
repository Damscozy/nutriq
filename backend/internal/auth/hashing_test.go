package auth

import (
	"context"
	"errors"
	"testing"

	"golang.org/x/crypto/bcrypt"
)

func TestHashingWaitsItsTurn(t *testing.T) {
	ctx := context.Background()
	hash, err := hashPassword(ctx, "a password", bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	for password, want := range map[string]bool{"a password": true, "another": false} {
		if got, err := passwordMatches(ctx, hash, password); got != want || err != nil {
			t.Errorf("%q: %v, %v", password, got, err)
		}
	}
	for range cap(hashing) {
		hashing <- struct{}{}
	}
	left, leave := context.WithCancel(ctx)
	leave()
	if _, err := passwordMatches(left, hash, "a password"); !errors.Is(err, context.Canceled) {
		t.Errorf("someone who left must stop waiting: %v", err)
	}
	for range cap(hashing) {
		<-hashing
	}
}
