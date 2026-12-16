package main

import (
	"net/http"

	"github.com/jackc/pgx/v5"
)

type accountOut struct {
	ID             int64  `db:"id" json:"id"`
	Name           string `db:"name" json:"name"`
	Type           string `db:"type" json:"type"`
	Color          string `db:"color" json:"color"`
	InitialBalance int64  `db:"initial_balance" json:"initial_balance"`
	Archived       bool   `db:"archived" json:"archived"`
	Balance        int64  `db:"balance" json:"balance"`
	TxCount        int64  `db:"tx_count" json:"tx_count"`
}

const accountsSQL = `
SELECT a.id, a.name, a.type, a.color, a.initial_balance, a.archived,
  a.initial_balance + COALESCE(SUM(CASE
     WHEN t.account_id = a.id AND t.kind = 'income' THEN t.amount
     WHEN t.account_id = a.id THEN -t.amount
     WHEN t.to_account_id = a.id THEN t.amount END), 0)::bigint AS balance,
  COUNT(t.id) AS tx_count
FROM accounts a
LEFT JOIN transactions t ON t.account_id = a.id OR t.to_account_id = a.id
WHERE a.user_id = $1 %s
GROUP BY a.id
ORDER BY a.archived, a.id`

func (s *Server) listAccountsData(r *http.Request, uid int64) ([]accountOut, error) {
	rows, err := s.db.Query(r.Context(), sprintfSQL(accountsSQL, ""), uid)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[accountOut])
	if out == nil {
		out = []accountOut{}
	}
	return out, err
}

func (s *Server) listAccounts(w http.ResponseWriter, r *http.Request, uid int64) error {
	out, err := s.listAccountsData(r, uid)
	if err != nil {
		return err
	}
	writeJSON(w, 200, out)
	return nil
}

type accountIn struct {
	Name           string `json:"name"`
	Type           string `json:"type"`
	InitialBalance int64  `json:"initial_balance"`
	Color          string `json:"color"`
	Archived       bool   `json:"archived"`
}

func (in *accountIn) validate() error {
	var err error
	if in.Name, err = cleanName(in.Name, 60); err != nil {
		return err
	}
	switch in.Type {
	case "cash", "bank", "ewallet", "credit", "investment", "other":
	default:
		return errBad("jenis akun tidak valid")
	}
	if in.InitialBalance > maxAmount || in.InitialBalance < -maxAmount {
		return errBad("saldo awal tidak wajar")
	}
	in.Color = validColor(in.Color, "#3b82f6")
	return nil
}

func (s *Server) getAccount(r *http.Request, uid, id int64) (accountOut, error) {
	rows, err := s.db.Query(r.Context(), sprintfSQL(accountsSQL, "AND a.id = $2"), uid, id)
	if err != nil {
		return accountOut{}, err
	}
	a, err := pgx.CollectOneRow(rows, pgx.RowToStructByName[accountOut])
	if err == pgx.ErrNoRows {
		return a, errNotFound()
	}
	return a, err
}

func (s *Server) createAccount(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in accountIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if err := in.validate(); err != nil {
		return err
	}
	var id int64
	if err := s.db.QueryRow(r.Context(), `INSERT INTO accounts(user_id,name,type,initial_balance,color,archived) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
		uid, in.Name, in.Type, in.InitialBalance, in.Color, in.Archived).Scan(&id); err != nil {
		return err
	}
	a, err := s.getAccount(r, uid, id)
	if err != nil {
		return err
	}
	writeJSON(w, 201, a)
	return nil
}

func (s *Server) updateAccount(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in accountIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if err := in.validate(); err != nil {
		return err
	}
	ct, err := s.db.Exec(r.Context(), `UPDATE accounts SET name=$1,type=$2,initial_balance=$3,color=$4,archived=$5 WHERE id=$6 AND user_id=$7`,
		in.Name, in.Type, in.InitialBalance, in.Color, in.Archived, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	a, err := s.getAccount(r, uid, id)
	if err != nil {
		return err
	}
	writeJSON(w, 200, a)
	return nil
}

func (s *Server) deleteAccount(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var n int
	if err := s.db.QueryRow(r.Context(), `SELECT (SELECT count(*) FROM transactions WHERE user_id=$1 AND (account_id=$2 OR to_account_id=$2)) + (SELECT count(*) FROM recurring WHERE user_id=$1 AND (account_id=$2 OR to_account_id=$2))`, uid, id).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return errConflict("akun masih punya transaksi atau transaksi berulang; arsipkan saja")
	}
	ct, err := s.db.Exec(r.Context(), `DELETE FROM accounts WHERE id=$1 AND user_id=$2`, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}
