package main

import (
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

type debtOut struct {
	ID        int64   `db:"id" json:"id"`
	Kind      string  `db:"kind" json:"kind"`
	Person    string  `db:"person" json:"person"`
	Principal int64   `db:"principal" json:"principal"`
	Date      string  `db:"date" json:"date"`
	DueDate   *string `db:"due_date" json:"due_date"`
	Note      string  `db:"note" json:"note"`
	Paid      int64   `db:"paid" json:"paid"`
}

const debtSelect = `SELECT d.id,d.kind,d.person,d.principal,to_char(d.date,'YYYY-MM-DD') AS date,to_char(d.due_date,'YYYY-MM-DD') AS due_date,d.note,
 COALESCE((SELECT sum(p.amount) FROM debt_payments p WHERE p.debt_id=d.id),0)::bigint AS paid
FROM debts d WHERE d.user_id=$1 `

func (s *Server) debtsData(r *http.Request, uid int64, extra string, args ...any) ([]debtOut, error) {
	rows, err := s.db.Query(r.Context(), debtSelect+extra, append([]any{uid}, args...)...)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[debtOut])
	if out == nil {
		out = []debtOut{}
	}
	return out, err
}

func (s *Server) listDebts(w http.ResponseWriter, r *http.Request, uid int64) error {
	out, err := s.debtsData(r, uid, `ORDER BY (principal <= COALESCE((SELECT sum(p.amount) FROM debt_payments p WHERE p.debt_id=d.id),0)), d.due_date NULLS LAST, d.id`)
	if err != nil {
		return err
	}
	writeJSON(w, 200, out)
	return nil
}

type debtIn struct {
	Kind      string  `json:"kind"`
	Person    string  `json:"person"`
	Principal int64   `json:"principal"`
	Date      string  `json:"date"`
	DueDate   *string `json:"due_date"`
	Note      string  `json:"note"`
}

func (in *debtIn) validate() (date time.Time, due *time.Time, err error) {
	if in.Kind != "debt" && in.Kind != "receivable" {
		err = errBad("jenis harus debt (utang) atau receivable (piutang)")
		return
	}
	if in.Person, err = cleanName(in.Person, 80); err != nil {
		return
	}
	if err = checkAmount(in.Principal); err != nil {
		return
	}
	if in.Note, err = cleanText(in.Note, 500); err != nil {
		return
	}
	if date, err = parseDate(in.Date); err != nil {
		return
	}
	if in.DueDate != nil && *in.DueDate != "" {
		var d time.Time
		if d, err = parseDate(*in.DueDate); err != nil {
			return
		}
		due = &d
	}
	return
}

func (s *Server) createDebt(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in debtIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	date, due, err := in.validate()
	if err != nil {
		return err
	}
	var id int64
	if err := s.db.QueryRow(r.Context(), `INSERT INTO debts(user_id,kind,person,principal,date,due_date,note) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
		uid, in.Kind, in.Person, in.Principal, date, due, in.Note).Scan(&id); err != nil {
		return err
	}
	out, err := s.debtsData(r, uid, `AND d.id=$2`, id)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 201, out[0])
	return nil
}

func (s *Server) updateDebt(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in debtIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	date, due, err := in.validate()
	if err != nil {
		return err
	}
	ct, err := s.db.Exec(r.Context(), `UPDATE debts SET kind=$1,person=$2,principal=$3,date=$4,due_date=$5,note=$6 WHERE id=$7 AND user_id=$8`,
		in.Kind, in.Person, in.Principal, date, due, in.Note, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	out, err := s.debtsData(r, uid, `AND d.id=$2`, id)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 200, out[0])
	return nil
}

func (s *Server) deleteDebt(w http.ResponseWriter, r *http.Request, uid int64) error {
	return s.simpleDelete(w, r, uid, "debts")
}

func (s *Server) listPayments(w http.ResponseWriter, r *http.Request, uid int64) error {
	did, err := pathID(r, "id")
	if err != nil {
		return err
	}
	return s.listEntries(w, r, uid, "debt_payments", "debt_id", did)
}

func (s *Server) addPayment(w http.ResponseWriter, r *http.Request, uid int64) error {
	did, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in entryIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if err := checkAmount(in.Amount); err != nil {
		return err
	}
	d, err := parseDate(in.Date)
	if err != nil {
		return err
	}
	note, err := cleanText(in.Note, 300)
	if err != nil {
		return err
	}
	cur, err := s.debtsData(r, uid, `AND d.id=$2`, did)
	if err != nil {
		return err
	}
	if len(cur) == 0 {
		return errNotFound()
	}
	if cur[0].Paid+in.Amount > cur[0].Principal {
		return errBad("pembayaran melebihi sisa utang/piutang")
	}
	if _, err := s.db.Exec(r.Context(), `INSERT INTO debt_payments(user_id,debt_id,amount,date,note) VALUES($1,$2,$3,$4,$5)`, uid, did, in.Amount, d, note); err != nil {
		return err
	}
	out, err := s.debtsData(r, uid, `AND d.id=$2`, did)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 201, out[0])
	return nil
}

func (s *Server) deletePayment(w http.ResponseWriter, r *http.Request, uid int64) error {
	return s.simpleDelete(w, r, uid, "debt_payments")
}
