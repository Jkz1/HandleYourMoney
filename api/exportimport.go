package main

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func (s *Server) exportCSV(w http.ResponseWriter, r *http.Request, uid int64) error {
	where, args, err := s.txWhere(r, uid)
	if err != nil {
		return err
	}
	rows, err := s.db.Query(r.Context(), `SELECT to_char(t.date,'YYYY-MM-DD'), t.kind, t.amount, a.name, COALESCE(ta.name,''), COALESCE(c.name,''), t.note, array_to_string(t.tags, ',')
FROM transactions t JOIN accounts a ON a.id=t.account_id LEFT JOIN accounts ta ON ta.id=t.to_account_id LEFT JOIN categories c ON c.id=t.category_id`+where+` ORDER BY t.date, t.id`, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="transaksi-%s.csv"`, s.today().Format(dateFmt)))
	w.Write([]byte("\xEF\xBB\xBF")) // BOM agar Excel membaca UTF-8
	cw := csv.NewWriter(w)
	cw.Write([]string{"tanggal", "jenis", "jumlah", "akun", "akun_tujuan", "kategori", "catatan", "tag"})
	for rows.Next() {
		var d, kind, acc, to, cat, note, tags string
		var amt int64
		if err := rows.Scan(&d, &kind, &amt, &acc, &to, &cat, &note, &tags); err != nil {
			return err
		}
		cw.Write([]string{d, kind, strconv.FormatInt(amt, 10), acc, to, csvSafe(cat), csvSafe(note), tags})
	}
	cw.Flush()
	return rows.Err()
}

// csvSafe mencegah formula injection saat dibuka di spreadsheet.
func csvSafe(v string) string {
	if v != "" && strings.ContainsRune("=+-@\t\r", rune(v[0])) {
		return "'" + v
	}
	return v
}

func (s *Server) exportBackup(w http.ResponseWriter, r *http.Request, uid int64) error {
	out := map[string]json.RawMessage{}
	for _, t := range []string{"accounts", "categories", "transactions", "budgets", "recurring", "goals", "goal_contributions", "debts", "debt_payments"} {
		var raw json.RawMessage
		if err := s.db.QueryRow(r.Context(), `SELECT COALESCE(json_agg(x ORDER BY x.id),'[]'::json) FROM `+t+` x WHERE x.user_id=$1`, uid).Scan(&raw); err != nil {
			return err
		}
		out[t] = raw
	}
	meta, _ := json.Marshal(map[string]string{"app": "myfinance", "exported_at": time.Now().UTC().Format(time.RFC3339)})
	out["meta"] = meta
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="backup-myfinance-%s.json"`, s.today().Format(dateFmt)))
	enc := json.NewEncoder(w)
	enc.SetIndent("", " ")
	return enc.Encode(out)
}

type importRow struct {
	Date      string `json:"date"`
	Kind      string `json:"kind"`
	Amount    int64  `json:"amount"`
	Account   string `json:"account"`
	ToAccount string `json:"to_account"`
	Category  string `json:"category"`
	Note      string `json:"note"`
	Tags      string `json:"tags"`
}

func normKind(k string) string {
	switch strings.ToLower(strings.TrimSpace(k)) {
	case "income", "pemasukan", "masuk", "in":
		return "income"
	case "expense", "pengeluaran", "keluar", "out":
		return "expense"
	case "transfer":
		return "transfer"
	}
	return ""
}

func parseFlexDate(v string) (time.Time, error) {
	v = strings.TrimSpace(v)
	for _, f := range []string{"2006-01-02", "02/01/2006", "2/1/2006", "02-01-2006", "2006/01/02"} {
		if t, err := time.Parse(f, v); err == nil {
			return t, nil
		}
	}
	return time.Time{}, errBad("tanggal tidak dikenali: " + v)
}

func (s *Server) importTx(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in struct {
		Rows []importRow `json:"rows"`
	}
	if err := readJSON(w, r, &in, 16<<20); err != nil {
		return err
	}
	if len(in.Rows) == 0 || len(in.Rows) > 20000 {
		return errBad("jumlah baris harus 1–20000")
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		return err
	}
	defer tx.Rollback(r.Context())
	accCache := map[string]int64{}
	catCache := map[string]int64{}
	getAcc := func(name string) (int64, error) {
		name = strings.TrimSpace(name)
		if name == "" {
			return 0, errBad("nama akun kosong")
		}
		k := strings.ToLower(name)
		if id, ok := accCache[k]; ok {
			return id, nil
		}
		var id int64
		err := tx.QueryRow(r.Context(), `SELECT id FROM accounts WHERE user_id=$1 AND lower(name)=lower($2)`, uid, name).Scan(&id)
		if err != nil {
			if len(name) > 60 {
				return 0, errBad("nama akun terlalu panjang")
			}
			if err := tx.QueryRow(r.Context(), `INSERT INTO accounts(user_id,name,type) VALUES($1,$2,'other') RETURNING id`, uid, name).Scan(&id); err != nil {
				return 0, err
			}
		}
		accCache[k] = id
		return id, nil
	}
	getCat := func(name, kind string) (*int64, error) {
		name = strings.TrimSpace(name)
		if name == "" || kind == "transfer" {
			return nil, nil
		}
		k := kind + "|" + strings.ToLower(name)
		if id, ok := catCache[k]; ok {
			return &id, nil
		}
		var id int64
		err := tx.QueryRow(r.Context(), `SELECT id FROM categories WHERE user_id=$1 AND kind=$2 AND lower(name)=lower($3)`, uid, kind, name).Scan(&id)
		if err != nil {
			if len(name) > 50 {
				return nil, errBad("nama kategori terlalu panjang")
			}
			if err := tx.QueryRow(r.Context(), `INSERT INTO categories(user_id,name,kind) VALUES($1,$2,$3) RETURNING id`, uid, name, kind).Scan(&id); err != nil {
				return nil, err
			}
		}
		catCache[k] = id
		return &id, nil
	}
	for i, row := range in.Rows {
		bad := func(err error) error {
			if ae, ok := err.(*apiError); ok {
				return errBad(fmt.Sprintf("baris %d: %s", i+1, ae.msg))
			}
			return err
		}
		kind := normKind(row.Kind)
		if kind == "" {
			return bad(errBad("jenis tidak valid"))
		}
		if err := checkAmount(row.Amount); err != nil {
			return bad(err)
		}
		d, err := parseFlexDate(row.Date)
		if err != nil {
			return bad(err)
		}
		accID, err := getAcc(row.Account)
		if err != nil {
			return bad(err)
		}
		var toID *int64
		if kind == "transfer" {
			id, err := getAcc(row.ToAccount)
			if err != nil {
				return bad(err)
			}
			if id == accID {
				return bad(errBad("akun asal dan tujuan sama"))
			}
			toID = &id
		}
		catID, err := getCat(row.Category, kind)
		if err != nil {
			return bad(err)
		}
		note, err := cleanText(row.Note, 500)
		if err != nil {
			return bad(err)
		}
		tags := cleanTags(strings.FieldsFunc(row.Tags, func(r rune) bool { return r == ',' || r == ';' }))
		if _, err := tx.Exec(r.Context(), `INSERT INTO transactions(user_id,kind,amount,date,note,tags,account_id,to_account_id,category_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			uid, kind, row.Amount, d, note, tags, accID, toID, catID); err != nil {
			return err
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		return err
	}
	writeJSON(w, 200, map[string]int{"imported": len(in.Rows)})
	return nil
}
