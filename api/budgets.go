package main

import (
	"net/http"

	"github.com/jackc/pgx/v5"
)

type budgetOut struct {
	ID            int64  `db:"id" json:"id"`
	CategoryID    int64  `db:"category_id" json:"category_id"`
	CategoryName  string `db:"category_name" json:"category_name"`
	CategoryColor string `db:"category_color" json:"category_color"`
	CategoryIcon  string `db:"category_icon" json:"category_icon"`
	Amount        int64  `db:"amount" json:"amount"`
	Spent         int64  `db:"spent" json:"spent"`
}

type budgetsResp struct {
	Period      string      `json:"period"`
	Items       []budgetOut `json:"items"`
	TotalBudget int64       `json:"total_budget"`
	TotalSpent  int64       `json:"total_spent"`
	Unbudgeted  int64       `json:"unbudgeted_spent"`
}

func (s *Server) budgetsData(r *http.Request, uid int64, period string) (budgetsResp, error) {
	resp := budgetsResp{Period: period, Items: []budgetOut{}}
	m, err := parseMonth(period)
	if err != nil {
		return resp, err
	}
	from, to := monthRange(m)
	rows, err := s.db.Query(r.Context(), `
SELECT b.id, b.category_id, c.name AS category_name, c.color AS category_color, c.icon AS category_icon, b.amount,
  COALESCE((SELECT sum(t.amount) FROM transactions t WHERE t.user_id=b.user_id AND t.kind='expense'
     AND t.category_id=b.category_id AND t.date >= $2 AND t.date < $3),0)::bigint AS spent
FROM budgets b JOIN categories c ON c.id=b.category_id
WHERE b.user_id=$1 AND b.period=$4 ORDER BY c.name`, uid, from, to, period)
	if err != nil {
		return resp, err
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByName[budgetOut])
	if err != nil {
		return resp, err
	}
	if items != nil {
		resp.Items = items
	}
	for _, b := range resp.Items {
		resp.TotalBudget += b.Amount
		resp.TotalSpent += b.Spent
	}
	err = s.db.QueryRow(r.Context(), `
SELECT COALESCE(sum(t.amount),0) FROM transactions t
WHERE t.user_id=$1 AND t.kind='expense' AND t.date >= $2 AND t.date < $3
  AND (t.category_id IS NULL OR NOT EXISTS (SELECT 1 FROM budgets b WHERE b.user_id=$1 AND b.period=$4 AND b.category_id=t.category_id))`,
		uid, from, to, period).Scan(&resp.Unbudgeted)
	return resp, err
}

func (s *Server) listBudgets(w http.ResponseWriter, r *http.Request, uid int64) error {
	period := r.URL.Query().Get("period")
	if period == "" {
		period = s.today().Format("2006-01")
	}
	resp, err := s.budgetsData(r, uid, period)
	if err != nil {
		return err
	}
	writeJSON(w, 200, resp)
	return nil
}

// setBudget: upsert anggaran per kategori per bulan; amount 0 = hapus.
func (s *Server) setBudget(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in struct {
		Period     string `json:"period"`
		CategoryID int64  `json:"category_id"`
		Amount     int64  `json:"amount"`
	}
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if _, err := parseMonth(in.Period); err != nil {
		return err
	}
	var kind string
	if err := s.db.QueryRow(r.Context(), `SELECT kind FROM categories WHERE id=$1 AND user_id=$2`, in.CategoryID, uid).Scan(&kind); err != nil {
		return errBad("kategori tidak ditemukan")
	}
	if kind != "expense" {
		return errBad("anggaran hanya untuk kategori pengeluaran")
	}
	if in.Amount == 0 {
		if _, err := s.db.Exec(r.Context(), `DELETE FROM budgets WHERE user_id=$1 AND category_id=$2 AND period=$3`, uid, in.CategoryID, in.Period); err != nil {
			return err
		}
	} else {
		if err := checkAmount(in.Amount); err != nil {
			return err
		}
		if _, err := s.db.Exec(r.Context(), `INSERT INTO budgets(user_id,category_id,period,amount) VALUES($1,$2,$3,$4)
ON CONFLICT (user_id,category_id,period) DO UPDATE SET amount=EXCLUDED.amount`, uid, in.CategoryID, in.Period, in.Amount); err != nil {
			return err
		}
	}
	resp, err := s.budgetsData(r, uid, in.Period)
	if err != nil {
		return err
	}
	writeJSON(w, 200, resp)
	return nil
}

func (s *Server) copyBudgets(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in struct {
		From string `json:"from"`
		To   string `json:"to"`
	}
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if _, err := parseMonth(in.From); err != nil {
		return err
	}
	if _, err := parseMonth(in.To); err != nil {
		return err
	}
	if _, err := s.db.Exec(r.Context(), `INSERT INTO budgets(user_id,category_id,period,amount)
SELECT user_id,category_id,$3,amount FROM budgets WHERE user_id=$1 AND period=$2
ON CONFLICT (user_id,category_id,period) DO NOTHING`, uid, in.From, in.To); err != nil {
		return err
	}
	resp, err := s.budgetsData(r, uid, in.To)
	if err != nil {
		return err
	}
	writeJSON(w, 200, resp)
	return nil
}
