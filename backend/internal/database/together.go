package database

import (
	"golang.org/x/sync/errgroup"

	"github.com/nutriq/backend/internal/database/db"
)

// maxTogether bounds how much of the pool one request can take.
const maxTogether = 8

// Together runs reads that don't need each other's results at the same time, so the request waits for the database
// once and not once per read. In a transaction they run one after another. It returns the first error. The other reads
// still finish, because stopping one midway would close its connection.
func Together(q *db.Queries, reads ...func() error) error {
	if q.InTx() {
		for _, read := range reads {
			if err := read(); err != nil {
				return err
			}
		}
		return nil
	}
	var g errgroup.Group
	g.SetLimit(maxTogether)
	for _, read := range reads {
		g.Go(read)
	}
	return g.Wait()
}

// Into is a read for Together that stores its result in dst.
func Into[T any](dst *T, read func() (T, error)) func() error {
	return func() (err error) {
		*dst, err = read()
		return err
	}
}

// IntoFound is Into for a row that may not exist. found then stays false.
func IntoFound[T any](dst *T, found *bool, read func() (T, error)) func() error {
	return func() error {
		v, err := read()
		if IsNotFound(err) {
			return nil
		}
		*dst, *found = v, err == nil
		return err
	}
}

// All sends a batch in one round trip and returns its first error, as in All(q.CreateMeals(ctx, rows).Exec).
func All(exec func(func(int, error))) (first error) {
	exec(func(_ int, err error) {
		if first == nil {
			first = err
		}
	})
	return first
}
