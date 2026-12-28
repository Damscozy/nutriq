package db

import "github.com/jackc/pgx/v5"

// InTx reports whether these queries share one transaction, so only one of them can run at a time.
func (q *Queries) InTx() bool {
	_, ok := q.db.(pgx.Tx)
	return ok
}
