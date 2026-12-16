package main

import (
	"context"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

type catTotal struct {
	CategoryID *int64 `db:"category_id" json:"category_id"`
	Name       string `db:"name" json:"name"`
	Color      string `db:"color" json:"color"`
	Icon       string `db:"icon" json:"icon"`
	Total      int64  `db:"total" json:"total"`
	Count      int64  `db:"count" json:"count"`
}

func (s *Server) categoryTotals(ctx context.Context, uid int64, kind string, from, to time.Time) ([]catTotal, error) {
	rows, err := s.db.Query(ctx, `
SELECT c.id AS category_id, COALESCE(c.name,'Tanpa kategori') AS name, COALESCE(c.color,'#94a3b8') AS color,
  COALESCE(c.icon,'❓') AS icon, sum(t.amount)::bigint AS total, count(*) AS count
FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
WHERE t.user_id=$1 AND t.kind=$2 AND t.date >= $3 AND t.date <= $4
GROUP BY c.id ORDER BY total DESC`, uid, kind, from, to)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[catTotal])
	if out == nil {
		out = []catTotal{}
	}
	return out, err
}

type flowPoint struct {
	Period  string `db:"period" json:"period"`
	Income  int64  `db:"income" json:"income"`
	Expense int64  `db:"expense" json:"expense"`
}

func (s *Server) cashflow(ctx context.Context, uid int64, from, to time.Time, group string) ([]flowPoint, error) {
	unit, format := "month", "YYYY-MM"
	if group == "day" {
		unit, format = "day", "YYYY-MM-DD"
	}
	rows, err := s.db.Query(ctx, `
WITH s AS (SELECT generate_series(date_trunc($3::text,$1::timestamp), date_trunc($3::text,$2::timestamp), ('1 '||$3::text)::interval) AS p)
SELECT to_char(s.p,$4::text) AS period,
  COALESCE(sum(t.amount) FILTER (WHERE t.kind='income'),0)::bigint AS income,
  COALESCE(sum(t.amount) FILTER (WHERE t.kind='expense'),0)::bigint AS expense
FROM s LEFT JOIN transactions t ON t.user_id=$5 AND t.kind IN ('income','expense')
  AND t.date >= $1::date AND t.date <= $2::date AND date_trunc($3::text, t.date::timestamp) = s.p
GROUP BY s.p ORDER BY s.p`, from, to, unit, format, uid)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[flowPoint])
	if out == nil {
		out = []flowPoint{}
	}
	return out, err
}

type netPoint struct {
	Period  string `db:"period" json:"period"`
	Balance int64  `db:"balance" json:"balance"`
}

func (s *Server) netWorth(ctx context.Context, uid int64, months int) ([]netPoint, error) {
	cur := s.today()
	first := time.Date(cur.Year(), cur.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -(months - 1), 0)
	last := time.Date(cur.Year(), cur.Month(), 1, 0, 0, 0, 0, time.UTC)
	rows, err := s.db.Query(ctx, `
WITH s AS (SELECT generate_series($2::timestamp, $3::timestamp, interval '1 month') AS p)
SELECT to_char(s.p,'YYYY-MM') AS period,
  ((SELECT COALESCE(sum(initial_balance),0) FROM accounts WHERE user_id=$1)
  + COALESCE((SELECT sum(CASE WHEN t.kind='income' THEN t.amount WHEN t.kind='expense' THEN -t.amount ELSE 0 END)
      FROM transactions t WHERE t.user_id=$1 AND t.date < (s.p + interval '1 month')::date),0))::bigint AS balance
FROM s ORDER BY s.p`, uid, first, last)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[netPoint])
	if out == nil {
		out = []netPoint{}
	}
	return out, err
}

func (s *Server) rangeParams(r *http.Request) (time.Time, time.Time, error) {
	q := r.URL.Query()
	to := s.today()
	from := time.Date(to.Year(), to.Month(), 1, 0, 0, 0, 0, time.UTC)
	var err error
	if v := q.Get("from"); v != "" {
		if from, err = parseDate(v); err != nil {
			return from, to, err
		}
	}
	if v := q.Get("to"); v != "" {
		if to, err = parseDate(v); err != nil {
			return from, to, err
		}
	}
	if to.Before(from) {
		return from, to, errBad("rentang tanggal tidak valid")
	}
	if to.Sub(from) > 366*24*time.Hour*20 {
		return from, to, errBad("rentang tanggal terlalu panjang")
	}
	return from, to, nil
}

func (s *Server) reportCashflow(w http.ResponseWriter, r *http.Request, uid int64) error {
	from, to, err := s.rangeParams(r)
	if err != nil {
		return err
	}
	group := r.URL.Query().Get("group")
	if group != "day" {
		group = "month"
	}
	if group == "day" && to.Sub(from) > 800*24*time.Hour {
		return errBad("rentang terlalu panjang untuk grup harian")
	}
	out, err := s.cashflow(r.Context(), uid, from, to, group)
	if err != nil {
		return err
	}
	writeJSON(w, 200, out)
	return nil
}

func (s *Server) reportCategories(w http.ResponseWriter, r *http.Request, uid int64) error {
	from, to, err := s.rangeParams(r)
	if err != nil {
		return err
	}
	kind := r.URL.Query().Get("kind")
	if kind != "income" {
		kind = "expense"
	}
	out, err := s.categoryTotals(r.Context(), uid, kind, from, to)
	if err != nil {
		return err
	}
	writeJSON(w, 200, out)
	return nil
}

func (s *Server) reportNetWorth(w http.ResponseWriter, r *http.Request, uid int64) error {
	n, _ := strconv.Atoi(r.URL.Query().Get("months"))
	if n < 1 || n > 120 {
		n = 12
	}
	out, err := s.netWorth(r.Context(), uid, n)
	if err != nil {
		return err
	}
	writeJSON(w, 200, out)
	return nil
}

func (s *Server) reportTopExpenses(w http.ResponseWriter, r *http.Request, uid int64) error {
	from, to, err := s.rangeParams(r)
	if err != nil {
		return err
	}
	rows, err := s.db.Query(r.Context(), txSelect+`WHERE t.user_id=$1 AND t.kind='expense' AND t.date >= $2 AND t.date <= $3 ORDER BY t.amount DESC, t.id DESC LIMIT 10`, uid, from, to)
	if err != nil {
		return err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[txRow])
	if err != nil {
		return err
	}
	if out == nil {
		out = []txRow{}
	}
	writeJSON(w, 200, out)
	return nil
}

// ---- dashboard ----

func (s *Server) dashboard(w http.ResponseWriter, r *http.Request, uid int64) error {
	ctx := r.Context()
	month := r.URL.Query().Get("month")
	if month == "" {
		month = s.today().Format("2006-01")
	}
	m, err := parseMonth(month)
	if err != nil {
		return err
	}
	from, next := monthRange(m)
	to := next.AddDate(0, 0, -1)
	prevFrom, _ := monthRange(from.AddDate(0, -1, 0))
	prevTo := from.AddDate(0, 0, -1)

	accounts, err := s.listAccountsData(r, uid)
	if err != nil {
		return err
	}
	var netWorth int64
	for _, a := range accounts {
		if !a.Archived || a.Balance != 0 {
			netWorth += a.Balance
		}
	}
	var income, expense, pIncome, pExpense int64
	sumQ := `SELECT COALESCE(sum(amount) FILTER (WHERE kind='income'),0), COALESCE(sum(amount) FILTER (WHERE kind='expense'),0) FROM transactions WHERE user_id=$1 AND date >= $2 AND date <= $3`
	if err := s.db.QueryRow(ctx, sumQ, uid, from, to).Scan(&income, &expense); err != nil {
		return err
	}
	if err := s.db.QueryRow(ctx, sumQ, uid, prevFrom, prevTo).Scan(&pIncome, &pExpense); err != nil {
		return err
	}
	cats, err := s.categoryTotals(ctx, uid, "expense", from, to)
	if err != nil {
		return err
	}
	flow, err := s.cashflow(ctx, uid, from.AddDate(0, -5, 0), to, "month")
	if err != nil {
		return err
	}
	// pengeluaran harian dalam bulan ini
	daily, err := s.cashflow(ctx, uid, from, to, "day")
	if err != nil {
		return err
	}
	budgets, err := s.budgetsData(r, uid, month)
	if err != nil {
		return err
	}
	upcoming, err := s.recurringData(ctx, uid, `AND r.active AND r.next_date <= $2 ORDER BY r.next_date, r.id LIMIT 20`, s.today().AddDate(0, 0, 14))
	if err != nil {
		return err
	}
	rows, err := s.db.Query(ctx, txSelect+`WHERE t.user_id=$1 ORDER BY t.date DESC, t.id DESC LIMIT 8`, uid)
	if err != nil {
		return err
	}
	recent, err := pgx.CollectRows(rows, pgx.RowToStructByName[txRow])
	if err != nil {
		return err
	}
	if recent == nil {
		recent = []txRow{}
	}
	goals, err := s.goalsData(r, uid, `ORDER BY g.id LIMIT 4`)
	if err != nil {
		return err
	}
	debts, err := s.debtsData(r, uid, `ORDER BY d.id`)
	if err != nil {
		return err
	}
	var owe, owed int64
	for _, d := range debts {
		rem := d.Principal - d.Paid
		if d.Kind == "debt" {
			owe += rem
		} else {
			owed += rem
		}
	}
	writeJSON(w, 200, map[string]any{
		"month": month, "today": s.today().Format(dateFmt),
		"net_worth": netWorth, "accounts": accounts,
		"income": income, "expense": expense, "prev_income": pIncome, "prev_expense": pExpense,
		"categories": cats, "cashflow": flow, "daily": daily, "budgets": budgets,
		"upcoming": upcoming, "recent": recent, "goals": goals,
		"debt_total": owe, "receivable_total": owed,
	})
	return nil
}
