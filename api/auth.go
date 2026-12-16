package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

const sessionCookie = "sid"
const sessionTTL = 30 * 24 * time.Hour

func hashToken(t string) string {
	h := sha256.Sum256([]byte(t))
	return hex.EncodeToString(h[:])
}

func (s *Server) currentUser(r *http.Request) (int64, error) {
	c, err := r.Cookie(sessionCookie)
	if err != nil || c.Value == "" {
		return 0, errUnauth
	}
	var uid int64
	err = s.db.QueryRow(r.Context(), `SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()`, hashToken(c.Value)).Scan(&uid)
	if err != nil {
		return 0, errUnauth
	}
	return uid, nil
}

func (s *Server) startSession(ctx context.Context, w http.ResponseWriter, r *http.Request, uid int64) error {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return err
	}
	tok := base64.RawURLEncoding.EncodeToString(b)
	exp := time.Now().Add(sessionTTL)
	if _, err := s.db.Exec(ctx, `INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)`, hashToken(tok), uid, exp); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: tok, Path: "/", Expires: exp, MaxAge: int(sessionTTL.Seconds()),
		HttpOnly: true, SameSite: http.SameSiteStrictMode,
		Secure: s.cfg.CookieSecure || r.Header.Get("X-Forwarded-Proto") == "https",
	})
	return nil
}

type userOut struct {
	ID    int64  `json:"id"`
	Email string `json:"email"`
	Name  string `json:"name"`
}

func (s *Server) getUser(ctx context.Context, uid int64) (userOut, error) {
	var u userOut
	err := s.db.QueryRow(ctx, `SELECT id,email,name FROM users WHERE id=$1`, uid).Scan(&u.ID, &u.Email, &u.Name)
	return u, err
}

func (s *Server) registrationOpen(ctx context.Context) (bool, error) {
	if s.cfg.AllowRegistration {
		return true, nil
	}
	var n int
	if err := s.db.QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&n); err != nil {
		return false, err
	}
	return n == 0, nil
}

func (s *Server) authStatus(w http.ResponseWriter, r *http.Request) error {
	open, err := s.registrationOpen(r.Context())
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]bool{"registration_open": open})
	return nil
}

type credIn struct {
	Email    string `json:"email"`
	Name     string `json:"name"`
	Password string `json:"password"`
}

func (s *Server) register(w http.ResponseWriter, r *http.Request) error {
	var in credIn
	if err := readJSON(w, r, &in, 1<<16); err != nil {
		return err
	}
	open, err := s.registrationOpen(r.Context())
	if err != nil {
		return err
	}
	if !open {
		return &apiError{http.StatusForbidden, "pendaftaran ditutup"}
	}
	addr, err := mail.ParseAddress(strings.TrimSpace(in.Email))
	if err != nil {
		return errBad("email tidak valid")
	}
	email := strings.ToLower(addr.Address)
	name := strings.TrimSpace(in.Name)
	if utf8.RuneCountInString(name) > 100 {
		return errBad("nama terlalu panjang")
	}
	if err := checkPassword(in.Password); err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), 12)
	if err != nil {
		return err
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		return err
	}
	defer tx.Rollback(r.Context())
	var uid int64
	if err := tx.QueryRow(r.Context(), `INSERT INTO users(email,name,password_hash) VALUES($1,$2,$3) RETURNING id`, email, name, string(hash)).Scan(&uid); err != nil {
		return err
	}
	if err := seedDefaults(r.Context(), tx, uid); err != nil {
		return err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return err
	}
	if err := s.startSession(r.Context(), w, r, uid); err != nil {
		return err
	}
	u, _ := s.getUser(r.Context(), uid)
	writeJSON(w, 201, u)
	return nil
}

func checkPassword(p string) error {
	if utf8.RuneCountInString(p) < 8 {
		return errBad("password minimal 8 karakter")
	}
	if len(p) > 72 {
		return errBad("password maksimal 72 byte")
	}
	return nil
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) error {
	ip := s.clientIP(r)
	if !s.lim.allow("login:"+ip, 10, 15*time.Minute) {
		return &apiError{http.StatusTooManyRequests, "terlalu banyak percobaan, coba lagi 15 menit lagi"}
	}
	var in credIn
	if err := readJSON(w, r, &in, 1<<16); err != nil {
		return err
	}
	var uid int64
	var hash string
	err := s.db.QueryRow(r.Context(), `SELECT id,password_hash FROM users WHERE email=$1`, strings.ToLower(strings.TrimSpace(in.Email))).Scan(&uid, &hash)
	if err != nil {
		bcrypt.CompareHashAndPassword(s.dummyHash, []byte(in.Password)) // samakan waktu
		return &apiError{http.StatusUnauthorized, "email atau password salah"}
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) != nil {
		return &apiError{http.StatusUnauthorized, "email atau password salah"}
	}
	s.lim.reset("login:" + ip)
	if err := s.startSession(r.Context(), w, r, uid); err != nil {
		return err
	}
	u, _ := s.getUser(r.Context(), uid)
	writeJSON(w, 200, u)
	return nil
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) error {
	if c, err := r.Cookie(sessionCookie); err == nil {
		s.db.Exec(r.Context(), `DELETE FROM sessions WHERE token_hash=$1`, hashToken(c.Value))
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", MaxAge: -1, HttpOnly: true})
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}

func (s *Server) me(w http.ResponseWriter, r *http.Request, uid int64) error {
	u, err := s.getUser(r.Context(), uid)
	if err != nil {
		return errUnauth
	}
	writeJSON(w, 200, u)
	return nil
}

func (s *Server) updateProfile(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in struct {
		Name string `json:"name"`
	}
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	name := strings.TrimSpace(in.Name)
	if utf8.RuneCountInString(name) > 100 {
		return errBad("nama terlalu panjang")
	}
	if _, err := s.db.Exec(r.Context(), `UPDATE users SET name=$1 WHERE id=$2`, name, uid); err != nil {
		return err
	}
	u, _ := s.getUser(r.Context(), uid)
	writeJSON(w, 200, u)
	return nil
}

func (s *Server) changePassword(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in struct {
		Current string `json:"current"`
		New     string `json:"new"`
	}
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if !s.lim.allow("pw:"+s.clientIP(r), 10, 15*time.Minute) {
		return &apiError{http.StatusTooManyRequests, "terlalu banyak percobaan"}
	}
	var hash string
	if err := s.db.QueryRow(r.Context(), `SELECT password_hash FROM users WHERE id=$1`, uid).Scan(&hash); err != nil {
		return err
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Current)) != nil {
		return errBad("password saat ini salah")
	}
	if err := checkPassword(in.New); err != nil {
		return err
	}
	nh, err := bcrypt.GenerateFromPassword([]byte(in.New), 12)
	if err != nil {
		return err
	}
	cur := ""
	if c, err := r.Cookie(sessionCookie); err == nil {
		cur = hashToken(c.Value)
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		return err
	}
	defer tx.Rollback(r.Context())
	if _, err := tx.Exec(r.Context(), `UPDATE users SET password_hash=$1 WHERE id=$2`, string(nh), uid); err != nil {
		return err
	}
	// akhiri semua sesi lain
	if _, err := tx.Exec(r.Context(), `DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2`, uid, cur); err != nil {
		return err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return err
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}

func (s *Server) deleteAllData(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in struct {
		Password string `json:"password"`
	}
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	var hash string
	if err := s.db.QueryRow(r.Context(), `SELECT password_hash FROM users WHERE id=$1`, uid).Scan(&hash); err != nil {
		return err
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) != nil {
		return errBad("password salah")
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		return err
	}
	defer tx.Rollback(r.Context())
	for _, t := range []string{"transactions", "recurring", "budgets", "goals", "debts", "accounts", "categories"} {
		if _, err := tx.Exec(r.Context(), "DELETE FROM "+t+" WHERE user_id=$1", uid); err != nil {
			return err
		}
	}
	if err := seedDefaults(r.Context(), tx, uid); err != nil {
		return err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return err
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}

func seedDefaults(ctx context.Context, tx pgx.Tx, uid int64) error {
	type c struct{ name, kind, color, icon string }
	cats := []c{
		{"Makanan & Minuman", "expense", "#f97316", "🍔"}, {"Transportasi", "expense", "#3b82f6", "🚗"},
		{"Belanja", "expense", "#ec4899", "🛍️"}, {"Tagihan & Utilitas", "expense", "#eab308", "💡"},
		{"Tempat Tinggal", "expense", "#8b5cf6", "🏠"}, {"Kesehatan", "expense", "#ef4444", "💊"},
		{"Pendidikan", "expense", "#06b6d4", "🎓"}, {"Hiburan", "expense", "#a855f7", "🎬"},
		{"Keluarga", "expense", "#14b8a6", "👨‍👩‍👧"}, {"Donasi & Zakat", "expense", "#22c55e", "🤲"},
		{"Asuransi", "expense", "#64748b", "🛡️"}, {"Cicilan", "expense", "#dc2626", "💳"},
		{"Lainnya", "expense", "#94a3b8", "📦"},
		{"Gaji", "income", "#16a34a", "💼"}, {"Bonus", "income", "#84cc16", "🎁"},
		{"Usaha", "income", "#0ea5e9", "🏪"}, {"Investasi", "income", "#6366f1", "📈"},
		{"Hadiah", "income", "#f43f5e", "🎉"}, {"Lainnya", "income", "#94a3b8", "💰"},
	}
	for _, x := range cats {
		if _, err := tx.Exec(ctx, `INSERT INTO categories(user_id,name,kind,color,icon) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, uid, x.name, x.kind, x.color, x.icon); err != nil {
			return err
		}
	}
	_, err := tx.Exec(ctx, `INSERT INTO accounts(user_id,name,type,color) VALUES($1,'Tunai','cash','#16a34a') ON CONFLICT DO NOTHING`, uid)
	return err
}
