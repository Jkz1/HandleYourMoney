package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

type client struct {
	t    *testing.T
	base string
	c    *http.Client
}

func (c *client) do(method, path string, body any, want int) map[string]any {
	c.t.Helper()
	raw := c.raw(method, path, body, want)
	var m map[string]any
	json.Unmarshal(raw, &m)
	return m
}

func (c *client) raw(method, path string, body any, want int) []byte {
	c.t.Helper()
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, c.base+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.c.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		c.t.Fatalf("%s %s: status %d (want %d): %s", method, path, resp.StatusCode, want, b)
	}
	return b
}

func (c *client) list(path string) []map[string]any {
	c.t.Helper()
	var out []map[string]any
	if err := json.Unmarshal(c.raw("GET", path, nil, 200), &out); err != nil {
		c.t.Fatal(err)
	}
	return out
}

func num(m map[string]any, k string) int64 { return int64(m[k].(float64)) }

func TestAPI(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL tidak diset")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	pool.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public`)
	if err := migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	loc, _ := time.LoadLocation("Asia/Jakarta")
	dummy, _ := bcrypt.GenerateFromPassword([]byte("x"), 4)
	s := &Server{db: pool, cfg: &Config{Loc: loc}, lim: newLimiter(), dummyHash: dummy}
	ts := httptest.NewServer(s.routes())
	defer ts.Close()
	jar, _ := cookiejar.New(nil)
	c := &client{t: t, base: ts.URL, c: &http.Client{Jar: jar}}

	// --- auth ---
	c.do("GET", "/api/accounts", nil, 401)
	if st := c.do("GET", "/api/auth/status", nil, 200); st["registration_open"] != true {
		t.Fatal("pendaftaran seharusnya terbuka untuk user pertama")
	}
	c.do("POST", "/api/auth/register", map[string]any{"email": "a@b.co", "password": "short"}, 400)
	c.do("POST", "/api/auth/register", map[string]any{"email": "a@b.co", "name": "Andi", "password": "password123"}, 201)
	c.do("POST", "/api/auth/register", map[string]any{"email": "x@b.co", "password": "password123"}, 403) // ditutup
	c.do("POST", "/api/auth/login", map[string]any{"email": "a@b.co", "password": "salah-salah"}, 401)

	// CSRF: origin asing ditolak
	req, _ := http.NewRequest("POST", ts.URL+"/api/auth/logout", strings.NewReader("{}"))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "http://evil.example")
	if resp, _ := c.c.Do(req); resp.StatusCode != 403 {
		t.Fatalf("origin asing harus 403, dapat %d", resp.StatusCode)
	}

	// --- akun & kategori bawaan ---
	accs := c.list("/api/accounts")
	if len(accs) != 1 || accs[0]["name"] != "Tunai" {
		t.Fatalf("akun bawaan salah: %v", accs)
	}
	cash := num(accs[0], "id")
	bank := num(c.do("POST", "/api/accounts", map[string]any{"name": "BCA", "type": "bank", "initial_balance": 1000000}, 201), "id")
	c.do("POST", "/api/accounts", map[string]any{"name": "BCA", "type": "bank"}, 409) // duplikat
	var food, salary int64
	for _, k := range c.list("/api/categories") {
		if k["name"] == "Makanan & Minuman" {
			food = num(k, "id")
		}
		if k["name"] == "Gaji" {
			salary = num(k, "id")
		}
	}
	if food == 0 || salary == 0 {
		t.Fatal("kategori bawaan tidak ada")
	}

	// --- transaksi & saldo ---
	today := s.today().Format(dateFmt)
	c.do("POST", "/api/transactions", map[string]any{"kind": "income", "amount": 5000000, "date": today, "account_id": bank, "category_id": salary}, 201)
	c.do("POST", "/api/transactions", map[string]any{"kind": "expense", "amount": 150000, "date": today, "account_id": bank, "category_id": food, "tags": []string{"#Makan", "makan", "kantor"}}, 201)
	c.do("POST", "/api/transactions", map[string]any{"kind": "expense", "amount": 1, "date": today, "account_id": bank, "category_id": salary}, 400)    // kategori salah jenis
	c.do("POST", "/api/transactions", map[string]any{"kind": "expense", "amount": -5, "date": today, "account_id": bank}, 400)                          // jumlah negatif
	c.do("POST", "/api/transactions", map[string]any{"kind": "transfer", "amount": 100, "date": today, "account_id": bank, "to_account_id": bank}, 400) // transfer ke diri
	tr := c.do("POST", "/api/transactions", map[string]any{"kind": "transfer", "amount": 500000, "date": today, "account_id": bank, "to_account_id": cash}, 201)
	balance := func(id int64) int64 {
		for _, a := range c.list("/api/accounts") {
			if num(a, "id") == id {
				return num(a, "balance")
			}
		}
		t.Fatal("akun tidak ada")
		return 0
	}
	// BCA: 1.000.000 + 5.000.000 - 150.000 - 500.000 = 5.350.000 ; Tunai: 500.000
	if b := balance(bank); b != 5350000 {
		t.Fatalf("saldo BCA = %d, seharusnya 5350000", b)
	}
	if b := balance(cash); b != 500000 {
		t.Fatalf("saldo Tunai = %d, seharusnya 500000", b)
	}
	c.do("DELETE", "/api/accounts/"+itoa(bank), nil, 409) // punya transaksi
	// ubah transfer jadi 200.000
	c.do("PUT", "/api/transactions/"+itoa(num(tr, "id")), map[string]any{"kind": "transfer", "amount": 200000, "date": today, "account_id": bank, "to_account_id": cash}, 200)
	if b := balance(cash); b != 200000 {
		t.Fatalf("saldo Tunai setelah edit = %d", b)
	}
	res := c.do("GET", "/api/transactions?kind=expense&q=%25&limit=10", nil, 200) // % di-escape, tidak cocok apa pun
	if num(res, "total") != 0 {
		t.Fatalf("pencarian wildcard harus ter-escape: %v", res["total"])
	}
	res = c.do("GET", "/api/transactions?tag=makan", nil, 200)
	if num(res, "total") != 1 || num(res, "sum_expense") != 150000 {
		t.Fatalf("filter tag salah: %v", res)
	}

	// --- anggaran ---
	period := today[:7]
	b := c.do("PUT", "/api/budgets", map[string]any{"period": period, "category_id": food, "amount": 100000}, 200)
	items := b["items"].([]any)
	if len(items) != 1 || int64(items[0].(map[string]any)["spent"].(float64)) != 150000 {
		t.Fatalf("anggaran salah: %v", b)
	}
	c.do("PUT", "/api/budgets", map[string]any{"period": period, "category_id": salary, "amount": 100}, 400) // bukan pengeluaran

	// --- transaksi berulang ---
	start := s.today().AddDate(0, -2, 0).Format(dateFmt)
	c.do("POST", "/api/recurring", map[string]any{"kind": "expense", "amount": 100000, "start_date": start, "account_id": cash, "category_id": food, "frequency": "monthly", "interval_n": 1, "auto_post": true, "active": true}, 201)
	res = c.do("GET", "/api/transactions?q=&limit=100", nil, 200)
	n := 0
	for _, x := range res["items"].([]any) {
		if x.(map[string]any)["recurring_id"] != nil {
			n++
		}
	}
	if n < 3 { // 2 bulan lalu, 1 bulan lalu, (dan bulan ini bila tanggalnya sudah lewat/sama)
		t.Fatalf("transaksi berulang yang terposting = %d, harusnya >= 3", n)
	}
	manual := c.do("POST", "/api/recurring", map[string]any{"kind": "expense", "amount": 50000, "start_date": today, "account_id": cash, "frequency": "weekly", "interval_n": 1, "auto_post": false, "active": true}, 201)
	if manual["next_date"] != today {
		t.Fatal("transaksi berulang manual tidak boleh otomatis")
	}
	after := c.do("POST", "/api/recurring/"+itoa(num(manual, "id"))+"/post", nil, 200)
	if after["next_date"] != s.today().AddDate(0, 0, 7).Format(dateFmt) {
		t.Fatalf("next_date setelah posting salah: %v", after["next_date"])
	}

	// --- target & utang ---
	g := c.do("POST", "/api/goals", map[string]any{"name": "Liburan", "target_amount": 1000000}, 201)
	gid := itoa(num(g, "id"))
	c.do("POST", "/api/goals/"+gid+"/contributions", map[string]any{"amount": 300000, "date": today}, 201)
	c.do("POST", "/api/goals/"+gid+"/contributions", map[string]any{"amount": -400000, "date": today}, 400)
	d := c.do("POST", "/api/debts", map[string]any{"kind": "debt", "person": "Budi", "principal": 1000000, "date": today}, 201)
	did := itoa(num(d, "id"))
	d = c.do("POST", "/api/debts/"+did+"/payments", map[string]any{"amount": 400000, "date": today}, 201)
	if num(d, "paid") != 400000 {
		t.Fatal("pembayaran utang salah")
	}
	c.do("POST", "/api/debts/"+did+"/payments", map[string]any{"amount": 700000, "date": today}, 400)

	// --- laporan ---
	dash := c.do("GET", "/api/dashboard", nil, 200)
	if num(dash, "income") != 5000000 {
		t.Fatalf("income dashboard = %v", dash["income"])
	}
	if num(dash, "debt_total") != 600000 {
		t.Fatalf("total utang = %v", dash["debt_total"])
	}
	c.raw("GET", "/api/reports/cashflow?from="+start+"&to="+today, nil, 200)
	c.raw("GET", "/api/reports/cashflow?group=day", nil, 200)
	c.raw("GET", "/api/reports/categories", nil, 200)
	nw := c.list("/api/reports/networth?months=3")
	if len(nw) != 3 {
		t.Fatalf("networth points = %d", len(nw))
	}
	c.raw("GET", "/api/reports/top-expenses", nil, 200)

	// --- ekspor & impor ---
	csv := string(c.raw("GET", "/api/export/transactions.csv", nil, 200))
	if !strings.Contains(csv, "tanggal,jenis,jumlah") || !strings.Contains(csv, "150000") {
		t.Fatalf("csv tidak sesuai: %s", csv)
	}
	if !json.Valid(c.raw("GET", "/api/export/backup.json", nil, 200)) {
		t.Fatal("backup bukan JSON valid")
	}
	imp := c.do("POST", "/api/import/transactions", map[string]any{"rows": []map[string]any{
		{"date": "15/03/2025", "kind": "pengeluaran", "amount": 25000, "account": "GoPay", "category": "Kopi", "note": "=SUM(A1)"},
		{"date": "2025-03-16", "kind": "transfer", "amount": 100000, "account": "GoPay", "to_account": "Tunai"},
	}}, 200)
	if num(imp, "imported") != 2 {
		t.Fatal("impor gagal")
	}
	c.do("POST", "/api/import/transactions", map[string]any{"rows": []map[string]any{{"date": "x", "kind": "income", "amount": 1, "account": "A"}}}, 400)

	// --- sesi: ganti password mengakhiri sesi lain ---
	c.do("PUT", "/api/auth/password", map[string]any{"current": "password123", "new": "passwordbaru1"}, 200)
	c.do("POST", "/api/auth/logout", nil, 200)
	c.do("GET", "/api/auth/me", nil, 401)
	c.do("POST", "/api/auth/login", map[string]any{"email": "a@b.co", "password": "passwordbaru1"}, 200)
	c.do("GET", "/api/auth/me", nil, 200)
}

func itoa(n int64) string {
	return strings.TrimSpace(strings.Replace(string(mustJSON(n)), "\"", "", -1))
}
func mustJSON(v any) []byte {
	b, _ := json.Marshal(v)
	return b
}

// Pemeriksaan Origin tidak butuh database: frontend dev (:3000) diteruskan ke :8080 dengan Origin asli.
func TestOriginCheck(t *testing.T) {
	ok := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })
	cases := []struct {
		name    string
		allowed string
		origin  string
		want    int
	}{
		{"tanpa origin", "", "", 204},
		{"origin sama dengan host", "", "http://example.test", 204},
		{"origin dev ditolak bila tidak didaftarkan", "", "http://localhost:3000", 403},
		{"origin dev diizinkan bila didaftarkan", "http://localhost:3000", "http://localhost:3000", 204},
		{"daftar dipisah koma dan garis miring akhir", "http://a.test:3000/, http://localhost:3000", "http://localhost:3000", 204},
		{"origin asing tetap ditolak", "http://localhost:3000", "http://evil.example", 403},
		{"port berbeda tetap ditolak", "http://localhost:3000", "http://localhost:3001", 403},
	}
	for _, c := range cases {
		s := &Server{cfg: &Config{AllowedOrigins: parseOrigins(c.allowed)}}
		req := httptest.NewRequest("POST", "http://example.test/api/auth/login", strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		if c.origin != "" {
			req.Header.Set("Origin", c.origin)
		}
		rec := httptest.NewRecorder()
		s.secure(ok).ServeHTTP(rec, req)
		if rec.Code != c.want {
			t.Errorf("%s: status %d, want %d", c.name, rec.Code, c.want)
		}
	}
}
