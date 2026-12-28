package auth

import (
	"context"
	"runtime"

	"golang.org/x/crypto/bcrypt"
)

// hashing bounds how many passwords are hashed at once. One hash takes a whole CPU for a moment, so without a limit a
// burst of sign-ins would slow every other request.
var hashing = make(chan struct{}, max(1, runtime.GOMAXPROCS(0)/2))

func whileHashing(ctx context.Context, f func()) error {
	select {
	case hashing <- struct{}{}:
	case <-ctx.Done():
		return ctx.Err()
	}
	defer func() { <-hashing }()
	f()
	return nil
}

func hashPassword(ctx context.Context, password string, cost int) (string, error) {
	var hash []byte
	var err error
	if waited := whileHashing(ctx, func() { hash, err = bcrypt.GenerateFromPassword([]byte(password), cost) }); waited != nil {
		return "", waited
	}
	return string(hash), err
}

// passwordMatches returns an error only when the password could not be checked.
func passwordMatches(ctx context.Context, hash, password string) (bool, error) {
	var err error
	if waited := whileHashing(ctx, func() { err = bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) }); waited != nil {
		return false, waited
	}
	return err == nil, nil
}
