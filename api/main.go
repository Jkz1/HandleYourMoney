package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

var version = "dev"

type Server struct {
	db        *pgxpool.Pool
	cfg       *Config
	lim       *limiter
	dummyHash []byte
}

func (s *Server) routes() http.Handler {
	mux := http.NewServeMux()
	A, H := s.A, s.H

	mux.HandleFunc("GET /healthz", H(func(w http.ResponseWriter, r *http.Request) error {
		if err := s.db.Ping(r.Context()); err != nil {
			return err
		}
		writeJSON(w, 200, map[string]string{"status": "ok", "version": version})
		return nil
	}))

	// auth
	mux.HandleFunc("GET /api/auth/status", H(s.authStatus))
	mux.HandleFunc("POST /api/auth/register", H(s.register))
	mux.HandleFunc("POST /api/auth/login", H(s.login))
	mux.HandleFunc("POST /api/auth/logout", H(s.logout))
	mux.HandleFunc("GET /api/auth/me", A(s.me))
	mux.HandleFunc("PUT /api/auth/profile", A(s.updateProfile))
	mux.HandleFunc("PUT /api/auth/password", A(s.changePassword))
	mux.HandleFunc("POST /api/auth/reset-data", A(s.deleteAllData))

	// master data
	mux.HandleFunc("GET /api/accounts", A(s.listAccounts))
	mux.HandleFunc("POST /api/accounts", A(s.createAccount))
	mux.HandleFunc("PUT /api/accounts/{id}", A(s.updateAccount))
	mux.HandleFunc("DELETE /api/accounts/{id}", A(s.deleteAccount))
	mux.HandleFunc("GET /api/categories", A(s.listCategories))
	mux.HandleFunc("POST /api/categories", A(s.createCategory))
	mux.HandleFunc("PUT /api/categories/{id}", A(s.updateCategory))
	mux.HandleFunc("DELETE /api/categories/{id}", A(s.deleteCategory))

	// transaksi
	mux.HandleFunc("GET /api/transactions", A(s.listTx))
	mux.HandleFunc("POST /api/transactions", A(s.createTx))
	mux.HandleFunc("POST /api/transactions/bulk-delete", A(s.bulkDeleteTx))
	mux.HandleFunc("PUT /api/transactions/{id}", A(s.updateTx))
	mux.HandleFunc("DELETE /api/transactions/{id}", A(s.deleteTx))
	mux.HandleFunc("GET /api/tags", A(s.listTags))

	// anggaran
	mux.HandleFunc("GET /api/budgets", A(s.listBudgets))
	mux.HandleFunc("PUT /api/budgets", A(s.setBudget))
	mux.HandleFunc("POST /api/budgets/copy", A(s.copyBudgets))

	// berulang
	mux.HandleFunc("GET /api/recurring", A(s.listRecurring))
	mux.HandleFunc("POST /api/recurring", A(s.createRecurring))
	mux.HandleFunc("PUT /api/recurring/{id}", A(s.updateRecurring))
	mux.HandleFunc("DELETE /api/recurring/{id}", A(s.deleteRecurring))
	mux.HandleFunc("POST /api/recurring/{id}/post", A(s.postRecurringNow))
	mux.HandleFunc("POST /api/recurring/{id}/skip", A(s.skipRecurring))

	// target tabungan
	mux.HandleFunc("GET /api/goals", A(s.listGoals))
	mux.HandleFunc("POST /api/goals", A(s.createGoal))
	mux.HandleFunc("PUT /api/goals/{id}", A(s.updateGoal))
	mux.HandleFunc("DELETE /api/goals/{id}", A(s.deleteGoal))
	mux.HandleFunc("GET /api/goals/{id}/contributions", A(s.listContributions))
	mux.HandleFunc("POST /api/goals/{id}/contributions", A(s.addContribution))
	mux.HandleFunc("DELETE /api/contributions/{id}", A(s.deleteContribution))

	// utang-piutang
	mux.HandleFunc("GET /api/debts", A(s.listDebts))
	mux.HandleFunc("POST /api/debts", A(s.createDebt))
	mux.HandleFunc("PUT /api/debts/{id}", A(s.updateDebt))
	mux.HandleFunc("DELETE /api/debts/{id}", A(s.deleteDebt))
	mux.HandleFunc("GET /api/debts/{id}/payments", A(s.listPayments))
	mux.HandleFunc("POST /api/debts/{id}/payments", A(s.addPayment))
	mux.HandleFunc("DELETE /api/payments/{id}", A(s.deletePayment))

	// laporan
	mux.HandleFunc("GET /api/dashboard", A(s.dashboard))
	mux.HandleFunc("GET /api/reports/cashflow", A(s.reportCashflow))
	mux.HandleFunc("GET /api/reports/categories", A(s.reportCategories))
	mux.HandleFunc("GET /api/reports/networth", A(s.reportNetWorth))
	mux.HandleFunc("GET /api/reports/top-expenses", A(s.reportTopExpenses))

	// ekspor / impor
	mux.HandleFunc("GET /api/export/transactions.csv", A(s.exportCSV))
	mux.HandleFunc("GET /api/export/backup.json", A(s.exportBackup))
	mux.HandleFunc("POST /api/import/transactions", A(s.importTx))

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 404, map[string]string{"error": "endpoint tidak ditemukan"})
	})
	mux.Handle("/", spaHandler())
	return s.secure(mux)
}

func connect(ctx context.Context, cfg *Config) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	for i := 0; i < 15; i++ { // tunggu database siap (berguna saat boot bersamaan)
		if err = pool.Ping(ctx); err == nil {
			return pool, nil
		}
		log.Printf("menunggu database: %v", err)
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
	return nil, err
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "version" {
		fmt.Println(version)
		return
	}
	cfg, err := loadConfig()
	if err != nil {
		log.Fatal(err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := connect(ctx, cfg)
	if err != nil {
		log.Fatalf("gagal konek database: %v", err)
	}
	defer pool.Close()
	if err := migrate(ctx, pool); err != nil {
		log.Fatalf("migrasi: %v", err)
	}
	dummy, _ := bcrypt.GenerateFromPassword([]byte("dummy-password"), 12)
	s := &Server{db: pool, cfg: cfg, lim: newLimiter(), dummyHash: dummy}

	// subcommand: myfinance passwd <email> <password-baru>
	if len(os.Args) > 1 && os.Args[1] == "passwd" {
		if len(os.Args) != 4 {
			log.Fatal("pemakaian: myfinance passwd <email> <password-baru>")
		}
		if err := checkPassword(os.Args[3]); err != nil {
			log.Fatal(err)
		}
		h, _ := bcrypt.GenerateFromPassword([]byte(os.Args[3]), 12)
		ct, err := pool.Exec(ctx, `UPDATE users SET password_hash=$1 WHERE email=lower($2)`, string(h), os.Args[2])
		if err != nil || ct.RowsAffected() == 0 {
			log.Fatalf("gagal: user tidak ditemukan (%v)", err)
		}
		pool.Exec(ctx, `DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE email=lower($1))`, os.Args[2])
		fmt.Println("password diperbarui, semua sesi login dihapus")
		return
	}

	go s.recurringLoop(ctx)
	srv := &http.Server{
		Addr: ":" + cfg.Port, Handler: s.routes(),
		ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 60 * time.Second,
		WriteTimeout: 120 * time.Second, IdleTimeout: 120 * time.Second,
	}
	go func() {
		<-ctx.Done()
		c, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		srv.Shutdown(c)
	}()
	log.Printf("myfinance %s berjalan di http://0.0.0.0:%s (zona waktu %s)", version, cfg.Port, cfg.Loc)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
