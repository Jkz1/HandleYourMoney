package main

import (
	"context"
	"log"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

type recRow struct {
	ID           int64   `db:"id" json:"id"`
	Kind         string  `db:"kind" json:"kind"`
	Amount       int64   `db:"amount" json:"amount"`
	AccountID    int64   `db:"account_id" json:"account_id"`
	AccountName  string  `db:"account_name" json:"account_name"`
	ToAccountID  *int64  `db:"to_account_id" json:"to_account_id"`
	CategoryID   *int64  `db:"category_id" json:"category_id"`
	CategoryName *string `db:"category_name" json:"category_name"`
	CategoryIcon *string `db:"category_icon" json:"category_icon"`
	Note         string  `db:"note" json:"note"`
	Frequency    string  `db:"frequency" json:"frequency"`
	IntervalN    int     `db:"interval_n" json:"interval_n"`
	StartDate    string  `db:"start_date" json:"start_date"`
	NextDate     string  `db:"next_date" json:"next_date"`
	EndDate      *string `db:"end_date" json:"end_date"`
	AutoPost     bool    `db:"auto_post" json:"auto_post"`
	Active       bool    `db:"active" json:"active"`
}

const recSelect = `
SELECT r.id, r.kind, r.amount, r.account_id, a.name AS account_name, r.to_account_id, r.category_id,
  c.name AS category_name, c.icon AS category_icon, r.note, r.frequency, r.interval_n,
  to_char(r.start_date,'YYYY-MM-DD') AS start_date, to_char(r.next_date,'YYYY-MM-DD') AS next_date,
  to_char(r.end_date,'YYYY-MM-DD') AS end_date, r.auto_post, r.active
FROM recurring r JOIN accounts a ON a.id=r.account_id LEFT JOIN categories c ON c.id=r.category_id `

func (s *Server) recurringData(ctx context.Context, uid int64, extra string, args ...any) ([]recRow, error) {
	rows, err := s.db.Query(ctx, recSelect+`WHERE r.user_id=$1 `+extra, append([]any{uid}, args...)...)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[recRow])
	if out == nil {
		out = []recRow{}
	}
	return out, err
}

func (s *Server) listRecurring(w http.ResponseWriter, r *http.Request, uid int64) error {
	out, err := s.recurringData(r.Context(), uid, `ORDER BY r.active DESC, r.next_date, r.id`)
	if err != nil {
		return err
	}
	writeJSON(w, 200, out)
	return nil
}

type recIn struct {
	txIn
	Frequency string  `json:"frequency"`
	IntervalN int     `json:"interval_n"`
	StartDate string  `json:"start_date"`
	EndDate   *string `json:"end_date"`
	AutoPost  bool    `json:"auto_post"`
	Active    bool    `json:"active"`
}

func (s *Server) validateRec(ctx context.Context, uid int64, in *recIn) (v txValid, start time.Time, end *time.Time, err error) {
	in.Date = in.StartDate
	v, err = s.validateTx(ctx, uid, in.txIn)
	if err != nil {
		return
	}
	switch in.Frequency {
	case "daily", "weekly", "monthly", "yearly":
	default:
		err = errBad("frekuensi tidak valid")
		return
	}
	if in.IntervalN < 1 || in.IntervalN > 365 {
		err = errBad("interval tidak valid")
		return
	}
	start = v.Date
	if in.EndDate != nil && *in.EndDate != "" {
		var e time.Time
		if e, err = parseDate(*in.EndDate); err != nil {
			return
		}
		if e.Before(start) {
			err = errBad("tanggal berakhir tidak boleh sebelum tanggal mulai")
			return
		}
		end = &e
	}
	return
}

func (s *Server) createRecurring(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in recIn
	if err := readJSON(w, r, &in, 1<<16); err != nil {
		return err
	}
	v, start, end, err := s.validateRec(r.Context(), uid, &in)
	if err != nil {
		return err
	}
	var id int64
	err = s.db.QueryRow(r.Context(), `INSERT INTO recurring(user_id,kind,amount,account_id,to_account_id,category_id,note,frequency,interval_n,start_date,next_date,end_date,auto_post,active)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13) RETURNING id`,
		uid, v.Kind, v.Amount, v.AccountID, v.ToAccountID, v.CategoryID, v.Note, in.Frequency, in.IntervalN, start, end, in.AutoPost, in.Active).Scan(&id)
	if err != nil {
		return err
	}
	// langsung proses bila jatuh temponya sudah lewat
	if _, err := s.runRecurring(r.Context()); err != nil {
		log.Printf("runRecurring: %v", err)
	}
	out, err := s.recurringData(r.Context(), uid, `AND r.id=$2`, id)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 201, out[0])
	return nil
}

func (s *Server) updateRecurring(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in recIn
	if err := readJSON(w, r, &in, 1<<16); err != nil {
		return err
	}
	v, start, end, err := s.validateRec(r.Context(), uid, &in)
	if err != nil {
		return err
	}
	// next_date dihitung ulang dari start_date hanya bila start_date berubah.
	ct, err := s.db.Exec(r.Context(), `UPDATE recurring SET kind=$1,amount=$2,account_id=$3,to_account_id=$4,category_id=$5,note=$6,frequency=$7,interval_n=$8,
 next_date = CASE WHEN start_date <> $9 THEN $9 ELSE next_date END, start_date=$9, end_date=$10, auto_post=$11, active=$12
WHERE id=$13 AND user_id=$14`,
		v.Kind, v.Amount, v.AccountID, v.ToAccountID, v.CategoryID, v.Note, in.Frequency, in.IntervalN, start, end, in.AutoPost, in.Active, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	if _, err := s.runRecurring(r.Context()); err != nil {
		log.Printf("runRecurring: %v", err)
	}
	out, err := s.recurringData(r.Context(), uid, `AND r.id=$2`, id)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 200, out[0])
	return nil
}

func (s *Server) deleteRecurring(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	ct, err := s.db.Exec(r.Context(), `DELETE FROM recurring WHERE id=$1 AND user_id=$2`, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}

type recDB struct {
	ID, UserID, AccountID, Amount int64
	ToAccountID, CategoryID       *int64
	Kind, Note, Frequency         string
	IntervalN                     int
	StartDate, NextDate           time.Time
	EndDate                       *time.Time
}

const recDBSelect = `SELECT id,user_id,account_id,amount,to_account_id,category_id,kind,note,frequency,interval_n,start_date,next_date,end_date FROM recurring `

func scanRecDB(rows pgx.Rows) ([]recDB, error) {
	defer rows.Close()
	var out []recDB
	for rows.Next() {
		var x recDB
		if err := rows.Scan(&x.ID, &x.UserID, &x.AccountID, &x.Amount, &x.ToAccountID, &x.CategoryID, &x.Kind, &x.Note, &x.Frequency, &x.IntervalN, &x.StartDate, &x.NextDate, &x.EndDate); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

// postOne membuat satu transaksi untuk next_date lalu memajukan jadwal.
func postOne(ctx context.Context, tx pgx.Tx, x *recDB) error {
	if _, err := tx.Exec(ctx, `INSERT INTO transactions(user_id,kind,amount,date,note,account_id,to_account_id,category_id,recurring_id)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, x.UserID, x.Kind, x.Amount, x.NextDate, x.Note, x.AccountID, x.ToAccountID, x.CategoryID, x.ID); err != nil {
		return err
	}
	return skipOne(ctx, tx, x)
}

func skipOne(ctx context.Context, tx pgx.Tx, x *recDB) error {
	x.NextDate = advance(x.NextDate, x.Frequency, x.IntervalN, x.StartDate.Day())
	active := x.EndDate == nil || !x.NextDate.After(*x.EndDate)
	_, err := tx.Exec(ctx, `UPDATE recurring SET next_date=$1, active=$2 WHERE id=$3`, x.NextDate, active, x.ID)
	return err
}

// runRecurring memposting semua transaksi berulang otomatis yang sudah jatuh tempo.
func (s *Server) runRecurring(ctx context.Context) (int, error) {
	today := s.today()
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, recDBSelect+`WHERE active AND auto_post AND next_date <= $1 FOR UPDATE SKIP LOCKED`, today)
	if err != nil {
		return 0, err
	}
	list, err := scanRecDB(rows)
	if err != nil {
		return 0, err
	}
	n := 0
	for i := range list {
		x := &list[i]
		for guard := 0; guard < 1000 && !x.NextDate.After(today) && (x.EndDate == nil || !x.NextDate.After(*x.EndDate)); guard++ {
			if err := postOne(ctx, tx, x); err != nil {
				return 0, err
			}
			n++
		}
	}
	return n, tx.Commit(ctx)
}

func (s *Server) recurringLoop(ctx context.Context) {
	run := func() {
		if n, err := s.runRecurring(ctx); err != nil {
			log.Printf("runRecurring: %v", err)
		} else if n > 0 {
			log.Printf("transaksi berulang: %d transaksi diposting", n)
		}
	}
	run()
	t := time.NewTicker(30 * time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			run()
			s.db.Exec(ctx, `DELETE FROM sessions WHERE expires_at < now()`)
		}
	}
}

// postRecurringNow: konfirmasi manual untuk transaksi berulang non-otomatis.
func (s *Server) postRecurringNow(w http.ResponseWriter, r *http.Request, uid int64) error {
	return s.actOnRecurring(w, r, uid, postOne)
}

func (s *Server) skipRecurring(w http.ResponseWriter, r *http.Request, uid int64) error {
	return s.actOnRecurring(w, r, uid, skipOne)
}

func (s *Server) actOnRecurring(w http.ResponseWriter, r *http.Request, uid int64, f func(context.Context, pgx.Tx, *recDB) error) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		return err
	}
	defer tx.Rollback(r.Context())
	rows, err := tx.Query(r.Context(), recDBSelect+`WHERE id=$1 AND user_id=$2 AND active FOR UPDATE`, id, uid)
	if err != nil {
		return err
	}
	list, err := scanRecDB(rows)
	if err != nil {
		return err
	}
	if len(list) == 0 {
		return errNotFound()
	}
	if err := f(r.Context(), tx, &list[0]); err != nil {
		return err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return err
	}
	out, err := s.recurringData(r.Context(), uid, `AND r.id=$2`, id)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 200, out[0])
	return nil
}
