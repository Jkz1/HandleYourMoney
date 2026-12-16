package main

import (
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

type apiError struct {
	status int
	msg    string
}

func (e *apiError) Error() string { return e.msg }

func errBad(m string) error      { return &apiError{http.StatusBadRequest, m} }
func errConflict(m string) error { return &apiError{http.StatusConflict, m} }
func errNotFound() error         { return &apiError{http.StatusNotFound, "data tidak ditemukan"} }

var errUnauth = &apiError{http.StatusUnauthorized, "belum login"}

type hfn func(w http.ResponseWriter, r *http.Request) error
type afn func(w http.ResponseWriter, r *http.Request, uid int64) error

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func readJSON(w http.ResponseWriter, r *http.Request, v any, limit int64) error {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(v); err != nil {
		return errBad("JSON tidak valid atau terlalu besar")
	}
	return nil
}

func mapErr(err error) error {
	var ae *apiError
	if errors.As(err, &ae) {
		return ae
	}
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		switch pe.Code {
		case "23505":
			return errConflict("data dengan nama/nilai yang sama sudah ada")
		case "23503":
			return errConflict("data masih dipakai oleh data lain")
		case "23514", "22001", "22003", "22007", "22P02":
			return errBad("data tidak valid")
		}
	}
	return err
}

func (s *Server) H(f hfn) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := mapErr(f(w, r)); err != nil {
			var ae *apiError
			if errors.As(err, &ae) {
				writeJSON(w, ae.status, map[string]string{"error": ae.msg})
				return
			}
			log.Printf("ERROR %s %s: %v", r.Method, r.URL.Path, err)
			writeJSON(w, 500, map[string]string{"error": "terjadi kesalahan pada server"})
		}
	}
}

// A membungkus handler yang butuh login.
func (s *Server) A(f afn) http.HandlerFunc {
	return s.H(func(w http.ResponseWriter, r *http.Request) error {
		uid, err := s.currentUser(r)
		if err != nil {
			return err
		}
		return f(w, r, uid)
	})
}

func pathID(r *http.Request, name string) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue(name), 10, 64)
	if err != nil || id <= 0 {
		return 0, errNotFound()
	}
	return id, nil
}

func (s *Server) clientIP(r *http.Request) string {
	if s.cfg.TrustProxy {
		if xf := r.Header.Get("X-Forwarded-For"); xf != "" {
			return strings.TrimSpace(strings.Split(xf, ",")[0])
		}
	}
	h, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return h
}

// ---- middleware ----

func (s *Server) secure(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			h.Set("Cache-Control", "no-store")
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				// perlindungan CSRF: hanya JSON, dan Origin (bila ada) harus sama dengan Host
				// atau terdaftar di ALLOWED_ORIGINS (untuk frontend dev yang berjalan terpisah).
				if o := r.Header.Get("Origin"); o != "" {
					u, err := url.Parse(o)
					if err != nil || (u.Host != r.Host && !s.cfg.AllowedOrigins[strings.ToLower(strings.TrimRight(o, "/"))]) {
						writeJSON(w, 403, map[string]string{"error": "origin tidak diizinkan"})
						return
					}
				}
				if r.ContentLength != 0 && !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
					writeJSON(w, 415, map[string]string{"error": "Content-Type harus application/json"})
					return
				}
			}
		}
		defer func() {
			if rec := recover(); rec != nil {
				log.Printf("PANIC %s %s: %v", r.Method, r.URL.Path, rec)
				writeJSON(w, 500, map[string]string{"error": "terjadi kesalahan pada server"})
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// ---- pembatas laju login ----

type limiter struct {
	mu   sync.Mutex
	hits map[string][]time.Time
}

func newLimiter() *limiter { return &limiter{hits: map[string][]time.Time{}} }

// allow mengembalikan false bila key sudah melewati max percobaan dalam window.
func (l *limiter) allow(key string, max int, window time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	cut := now.Add(-window)
	var keep []time.Time
	for _, t := range l.hits[key] {
		if t.After(cut) {
			keep = append(keep, t)
		}
	}
	if len(keep) >= max {
		l.hits[key] = keep
		return false
	}
	l.hits[key] = append(keep, now)
	return true
}

func (l *limiter) reset(key string) {
	l.mu.Lock()
	delete(l.hits, key)
	l.mu.Unlock()
}
