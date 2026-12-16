package main

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type txRow struct {
	ID            int64    `db:"id" json:"id"`
	Kind          string   `db:"kind" json:"kind"`
	Amount        int64    `db:"amount" json:"amount"`
	Date          string   `db:"date" json:"date"`
	Note          string   `db:"note" json:"note"`
	Tags          []string `db:"tags" json:"tags"`
	AccountID     int64    `db:"account_id" json:"account_id"`
	AccountName   string   `db:"account_name" json:"account_name"`
	ToAccountID   *int64   `db:"to_account_id" json:"to_account_id"`
	ToAccountName *string  `db:"to_account_name" json:"to_account_name"`
	CategoryID    *int64   `db:"category_id" json:"category_id"`
	CategoryName  *string  `db:"category_name" json:"category_name"`
	CategoryColor *string  `db:"category_color" json:"category_color"`
	CategoryIcon  *string  `db:"category_icon" json:"category_icon"`
	RecurringID   *int64   `db:"recurring_id" json:"recurring_id"`
}

const txSelect = `
SELECT t.id, t.kind, t.amount, to_char(t.date,'YYYY-MM-DD') AS date, t.note, t.tags,
  t.account_id, a.name AS account_name, t.to_account_id, ta.name AS to_account_name,
  t.category_id, c.name AS category_name, c.color AS category_color, c.icon AS category_icon, t.recurring_id
FROM transactions t
JOIN accounts a ON a.id = t.account_id
LEFT JOIN accounts ta ON ta.id = t.to_account_id
LEFT JOIN categories c ON c.id = t.category_id `

type txIn struct {
	Kind        string   `json:"kind"`
	Amount      int64    `json:"amount"`
	Date        string   `json:"date"`
	AccountID   int64    `json:"account_id"`
	ToAccountID *int64   `json:"to_account_id"`
	CategoryID  *int64   `json:"category_id"`
	Note        string   `json:"note"`
	Tags        []string `json:"tags"`
}

type txValid struct {
	Kind        string
	Amount      int64
	Date        time.Time
	AccountID   int64
	ToAccountID *int64
	CategoryID  *int64
	Note        string
	Tags        []string
}

// validateTx memeriksa input dan kepemilikan akun/kategori.
func (s *Server) validateTx(ctx context.Context, uid int64, in txIn) (txValid, error) {
	v := txValid{Kind: in.Kind, Amount: in.Amount, AccountID: in.AccountID, ToAccountID: in.ToAccountID, CategoryID: in.CategoryID}
	switch in.Kind {
	case "income", "expense", "transfer":
	default:
		return v, errBad("jenis transaksi tidak valid")
	}
	if err := checkAmount(in.Amount); err != nil {
		return v, err
	}
	d, err := parseDate(in.Date)
	if err != nil {
		return v, err
	}
	v.Date = d
	if v.Note, err = cleanText(in.Note, 500); err != nil {
		return v, err
	}
	v.Tags = cleanTags(in.Tags)
	ids := []int64{in.AccountID}
	if in.Kind == "transfer" {
		if in.ToAccountID == nil || *in.ToAccountID == in.AccountID {
			return v, errBad("akun tujuan transfer harus berbeda dari akun asal")
		}
		ids = append(ids, *in.ToAccountID)
		v.CategoryID = nil
	} else {
		v.ToAccountID = nil
	}
	var n int
	if err := s.db.QueryRow(ctx, `SELECT count(*) FROM accounts WHERE user_id=$1 AND id = ANY($2)`, uid, ids).Scan(&n); err != nil {
		return v, err
	}
	if n != len(ids) {
		return v, errBad("akun tidak ditemukan")
	}
	if v.CategoryID != nil {
		var kind string
		if err := s.db.QueryRow(ctx, `SELECT kind FROM categories WHERE id=$1 AND user_id=$2`, *v.CategoryID, uid).Scan(&kind); err != nil {
			return v, errBad("kategori tidak ditemukan")
		}
		if kind != in.Kind {
			return v, errBad("jenis kategori tidak cocok dengan jenis transaksi")
		}
	}
	return v, nil
}

func (s *Server) getTx(ctx context.Context, uid, id int64) (txRow, error) {
	rows, err := s.db.Query(ctx, txSelect+`WHERE t.user_id=$1 AND t.id=$2`, uid, id)
	if err != nil {
		return txRow{}, err
	}
	t, err := pgx.CollectOneRow(rows, pgx.RowToStructByName[txRow])
	if err == pgx.ErrNoRows {
		return t, errNotFound()
	}
	return t, err
}

func (s *Server) createTx(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in txIn
	if err := readJSON(w, r, &in, 1<<16); err != nil {
		return err
	}
	v, err := s.validateTx(r.Context(), uid, in)
	if err != nil {
		return err
	}
	var id int64
	if err := s.db.QueryRow(r.Context(), `INSERT INTO transactions(user_id,kind,amount,date,note,tags,account_id,to_account_id,category_id)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, uid, v.Kind, v.Amount, v.Date, v.Note, v.Tags, v.AccountID, v.ToAccountID, v.CategoryID).Scan(&id); err != nil {
		return err
	}
	t, err := s.getTx(r.Context(), uid, id)
	if err != nil {
		return err
	}
	writeJSON(w, 201, t)
	return nil
}

func (s *Server) updateTx(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in txIn
	if err := readJSON(w, r, &in, 1<<16); err != nil {
		return err
	}
	v, err := s.validateTx(r.Context(), uid, in)
	if err != nil {
		return err
	}
	ct, err := s.db.Exec(r.Context(), `UPDATE transactions SET kind=$1,amount=$2,date=$3,note=$4,tags=$5,account_id=$6,to_account_id=$7,category_id=$8 WHERE id=$9 AND user_id=$10`,
		v.Kind, v.Amount, v.Date, v.Note, v.Tags, v.AccountID, v.ToAccountID, v.CategoryID, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	t, err := s.getTx(r.Context(), uid, id)
	if err != nil {
		return err
	}
	writeJSON(w, 200, t)
	return nil
}

func (s *Server) deleteTx(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	ct, err := s.db.Exec(r.Context(), `DELETE FROM transactions WHERE id=$1 AND user_id=$2`, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}

func (s *Server) bulkDeleteTx(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in struct {
		IDs []int64 `json:"ids"`
	}
	if err := readJSON(w, r, &in, 1<<18); err != nil {
		return err
	}
	if len(in.IDs) == 0 || len(in.IDs) > 5000 {
		return errBad("jumlah transaksi yang dihapus tidak valid")
	}
	ct, err := s.db.Exec(r.Context(), `DELETE FROM transactions WHERE user_id=$1 AND id = ANY($2)`, uid, in.IDs)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]int64{"deleted": ct.RowsAffected()})
	return nil
}

// txWhere membangun klausa WHERE dari query string.
func (s *Server) txWhere(r *http.Request, uid int64) (string, []any, error) {
	q := r.URL.Query()
	where := []string{"t.user_id = $1"}
	args := []any{uid}
	add := func(cond string, v any) {
		args = append(args, v)
		where = append(where, strings.ReplaceAll(cond, "?", fmt.Sprintf("$%d", len(args))))
	}
	if v := q.Get("from"); v != "" {
		d, err := parseDate(v)
		if err != nil {
			return "", nil, err
		}
		add("t.date >= ?", d)
	}
	if v := q.Get("to"); v != "" {
		d, err := parseDate(v)
		if err != nil {
			return "", nil, err
		}
		add("t.date <= ?", d)
	}
	if v := q.Get("kind"); v != "" {
		if v != "income" && v != "expense" && v != "transfer" {
			return "", nil, errBad("jenis tidak valid")
		}
		add("t.kind = ?", v)
	}
	if v := q.Get("account_id"); v != "" {
		id, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			return "", nil, errBad("account_id tidak valid")
		}
		args = append(args, id)
		where = append(where, fmt.Sprintf("(t.account_id = $%d OR t.to_account_id = $%d)", len(args), len(args)))
	}
	if v := q.Get("category_id"); v != "" {
		if v == "none" {
			where = append(where, "t.category_id IS NULL AND t.kind <> 'transfer'")
		} else {
			id, err := strconv.ParseInt(v, 10, 64)
			if err != nil {
				return "", nil, errBad("category_id tidak valid")
			}
			add("t.category_id = ?", id)
		}
	}
	if v := strings.TrimSpace(q.Get("q")); v != "" {
		esc := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(v)
		add("t.note ILIKE ?", "%"+esc+"%")
	}
	if v := strings.ToLower(strings.TrimSpace(strings.TrimLeft(q.Get("tag"), "#"))); v != "" {
		add("? = ANY(t.tags)", v)
	}
	if v := q.Get("min"); v != "" {
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			return "", nil, errBad("min tidak valid")
		}
		add("t.amount >= ?", n)
	}
	if v := q.Get("max"); v != "" {
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			return "", nil, errBad("max tidak valid")
		}
		add("t.amount <= ?", n)
	}
	return " WHERE " + strings.Join(where, " AND "), args, nil
}

func (s *Server) listTx(w http.ResponseWriter, r *http.Request, uid int64) error {
	where, args, err := s.txWhere(r, uid)
	if err != nil {
		return err
	}
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 500 {
		limit = 50
	}
	page, _ := strconv.Atoi(q.Get("page"))
	if page < 1 {
		page = 1
	}
	order := "t.date DESC, t.id DESC"
	switch q.Get("sort") {
	case "date_asc":
		order = "t.date ASC, t.id ASC"
	case "amount_desc":
		order = "t.amount DESC, t.id DESC"
	case "amount_asc":
		order = "t.amount ASC, t.id DESC"
	}
	var total, income, expense int64
	if err := s.db.QueryRow(r.Context(), `SELECT count(*),
COALESCE(sum(amount) FILTER (WHERE kind='income'),0), COALESCE(sum(amount) FILTER (WHERE kind='expense'),0)
FROM transactions t`+where, args...).Scan(&total, &income, &expense); err != nil {
		return err
	}
	rows, err := s.db.Query(r.Context(), txSelect+where+" ORDER BY "+order+fmt.Sprintf(" LIMIT %d OFFSET %d", limit, (page-1)*limit), args...)
	if err != nil {
		return err
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByName[txRow])
	if err != nil {
		return err
	}
	if items == nil {
		items = []txRow{}
	}
	writeJSON(w, 200, map[string]any{"items": items, "total": total, "sum_income": income, "sum_expense": expense, "page": page, "limit": limit})
	return nil
}

func (s *Server) listTags(w http.ResponseWriter, r *http.Request, uid int64) error {
	rows, err := s.db.Query(r.Context(), `SELECT tag, count(*) FROM transactions, unnest(tags) AS tag WHERE user_id=$1 GROUP BY tag ORDER BY count(*) DESC, tag LIMIT 200`, uid)
	if err != nil {
		return err
	}
	defer rows.Close()
	type tg struct {
		Tag   string `json:"tag"`
		Count int64  `json:"count"`
	}
	out := []tg{}
	for rows.Next() {
		var t tg
		if err := rows.Scan(&t.Tag, &t.Count); err != nil {
			return err
		}
		out = append(out, t)
	}
	writeJSON(w, 200, out)
	return rows.Err()
}
