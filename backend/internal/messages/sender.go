package messages

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/notifications/push"
)

const (
	emailBatch   = 20
	emailsAtOnce = 4
	// maxAttempts is how often one delivery is tried when a service does not answer: about 5 minutes for a small message.
	maxAttempts = 20
)

// Sender delivers queued messages as a background job. After a timeout or a restart a delivery is sent again. That is
// safe: a phone shows one notification per message (push.Message.Key), and Ensend sends one email per mailer.Message.Key.
type Sender struct {
	Q      *db.Queries
	Tx     database.TxRunner
	Push   push.Service
	Mailer mailer.Mailer
	Now    func() time.Time // tests only
}

func (s Sender) Tick(ctx context.Context) error {
	work, err := s.Q.MessageWork(ctx)
	if err != nil {
		return err
	}
	var errs []error
	if work.Sending {
		if err := s.Q.RequeueInterrupted(ctx); err != nil {
			return err
		}
		// One service that is down must not hold up the other.
		errs = append(errs, s.drain(ctx, channelPush, push.MaxBatch, s.sendPush), s.drain(ctx, channelEmail, emailBatch, s.sendEmail),
			s.Q.SkipQueued(ctx), s.Q.FinishMessages(ctx))
	}
	if work.Receipts {
		errs = append(errs, s.receipts(ctx))
	}
	return errors.Join(errs...)
}

// drain sends batches until nothing is left. It stops when the service has a problem; the next tick tries again.
func (s Sender) drain(ctx context.Context, channel string, batch int32, send func(context.Context, []job) ([]db.SaveDeliveryParams, error)) error {
	for ctx.Err() == nil {
		rows, err := s.Q.ClaimDeliveries(ctx, db.ClaimDeliveriesParams{Channel: channel, Lim: batch})
		if err != nil || len(rows) == 0 {
			return err
		}
		var jobs []job
		var done []db.SaveDeliveryParams
		for _, r := range rows {
			j := job{ClaimDeliveriesRow: r}
			if !r.Wanted {
				done = append(done, result(r, "skipped", "no_longer_wanted"))
			} else if err := json.Unmarshal(r.Content, &j.content); err != nil {
				done = append(done, result(r, "failed", "Unknown"))
			} else {
				jobs = append(jobs, j)
			}
		}
		var problem error
		if len(jobs) > 0 {
			var sent []db.SaveDeliveryParams
			sent, problem = send(ctx, jobs)
			done = append(done, sent...)
		}
		// What was sent has to be written down even when the server is stopping.
		saving, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		err = s.save(saving, done)
		cancel()
		if err != nil || problem != nil {
			return errors.Join(err, problem)
		}
	}
	return ctx.Err()
}

type job struct {
	db.ClaimDeliveriesRow
	content Content
}

func result(r db.ClaimDeliveriesRow, status, reason string) db.SaveDeliveryParams {
	p := db.SaveDeliveryParams{ID: r.ID, Status: status}
	if reason != "" {
		p.Error = &reason
	}
	return p
}

// later puts a delivery back in the queue, or gives up after the last attempt.
func later(r db.ClaimDeliveriesRow, reason string) db.SaveDeliveryParams {
	if r.Attempts >= maxAttempts {
		return result(r, "failed", reason)
	}
	return result(r, "queued", "")
}

func (s Sender) save(ctx context.Context, done []db.SaveDeliveryParams) error {
	if len(done) == 0 {
		return nil
	}
	return s.Tx.InTx(ctx, func(q *db.Queries) error { return database.All(q.SaveDelivery(ctx, done).Exec) })
}

func (s Sender) sendPush(ctx context.Context, jobs []job) ([]db.SaveDeliveryParams, error) {
	msgs := make([]push.Message, 0, len(jobs))
	for _, j := range jobs {
		msgs = append(msgs, notification(j.MessageID, j.content, *j.PushToken))
	}
	out := make([]db.SaveDeliveryParams, 0, len(jobs))
	tickets, err := s.Push.Send(ctx, msgs)
	if err != nil {
		for _, j := range jobs {
			out = append(out, later(j.ClaimDeliveriesRow, "no_answer"))
		}
		return out, err
	}
	for i, t := range tickets {
		status := "accepted"
		if t.ID == "" {
			status = "sent"
		}
		r := result(jobs[i].ClaimDeliveriesRow, status, "")
		if t.ID != "" {
			r.TicketID = &t.ID
		}
		if t.Error != "" {
			r = result(jobs[i].ClaimDeliveriesRow, "failed", t.Error)
			if err := s.forget(ctx, t.Error, msgs[i].To); err != nil {
				slog.WarnContext(ctx, "old push token not removed", "err", err)
			}
		}
		out = append(out, r)
	}
	return out, nil
}

func (s Sender) forget(ctx context.Context, code, token string) error {
	if code != push.NotRegistered {
		return nil
	}
	return s.Q.DeleteDeviceToken(ctx, token)
}

func (s Sender) sendEmail(ctx context.Context, jobs []job) ([]db.SaveDeliveryParams, error) {
	out, problems := make([]db.SaveDeliveryParams, len(jobs)), make([]error, len(jobs))
	var wg sync.WaitGroup
	slots := make(chan struct{}, emailsAtOnce)
	for i, j := range jobs {
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			m := newsletter(j.content, j.UnsubscribeToken.String(), j.Email)
			m.Key = j.ID.String()
			out[i], problems[i] = emailResult(j.ClaimDeliveriesRow, s.Mailer.Send(ctx, m))
		})
	}
	wg.Wait()
	return out, errors.Join(problems...)
}

// emailResult tells a problem with one address, which ends that delivery, from a problem with the service, which stops
// the batch. The service's own words stay out of the error: they can repeat an address.
func emailResult(r db.ClaimDeliveriesRow, err error) (db.SaveDeliveryParams, error) {
	if err == nil {
		return result(r, "sent", ""), nil
	}
	var refused *mailer.StatusError
	if !errors.As(err, &refused) {
		return later(r, "no_answer"), errors.New("email service: no answer")
	}
	reason := "status_" + strconv.Itoa(refused.Status)
	switch code := refused.Status; {
	case code >= 500, code == http.StatusUnauthorized, code == http.StatusPaymentRequired, code == http.StatusForbidden,
		code == http.StatusRequestTimeout, code == http.StatusTooManyRequests:
		return later(r, reason), errors.New("email service: " + reason)
	}
	return result(r, "failed", reason), nil
}

// receipts asks whether Firebase and Apple took the notifications that Expo accepted earlier.
func (s Sender) receipts(ctx context.Context) error {
	rows, err := s.Q.AwaitingReceipt(ctx)
	if err != nil || len(rows) == 0 {
		return err
	}
	ids := make([]string, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.TicketID)
	}
	answers, err := s.Push.Receipts(ctx, ids)
	if err != nil {
		return err
	}
	now := time.Now
	if s.Now != nil {
		now = s.Now
	}
	var done []db.SaveDeliveryParams
	for _, r := range rows {
		code, answered := answers[r.TicketID]
		p := db.SaveDeliveryParams{ID: r.ID, Status: "sent", TicketID: &r.TicketID}
		switch {
		case answered && code != "":
			p.Status, p.Error = "failed", &code
			if err := s.forget(ctx, code, r.PushToken); err != nil {
				return err
			}
		case !answered && now().Sub(r.UpdatedAt) < 24*time.Hour:
			continue
		}
		done = append(done, p)
	}
	return s.save(ctx, done)
}
