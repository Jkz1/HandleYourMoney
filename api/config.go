package main

import (
	"fmt"
	"os"
	"strings"
	"time"
	_ "time/tzdata"
)

type Config struct {
	DatabaseURL       string
	Port              string
	AllowRegistration bool
	CookieSecure      bool
	TrustProxy        bool
	AllowedOrigins    map[string]bool // origin tepercaya selain Host sendiri (mis. frontend dev di :3000)
	Loc               *time.Location
}

func envBool(k string) bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(k))) {
	case "1", "true", "yes", "ya", "on":
		return true
	}
	return false
}

// parseOrigins membaca daftar origin dipisah koma, mis. "http://localhost:3000,http://127.0.0.1:3000".
func parseOrigins(v string) map[string]bool {
	out := map[string]bool{}
	for _, o := range strings.Split(v, ",") {
		if o = strings.ToLower(strings.TrimRight(strings.TrimSpace(o), "/")); o != "" {
			out[o] = true
		}
	}
	return out
}

func loadConfig() (*Config, error) {
	c := &Config{
		DatabaseURL:       os.Getenv("DATABASE_URL"),
		Port:              os.Getenv("PORT"),
		AllowRegistration: envBool("ALLOW_REGISTRATION"),
		CookieSecure:      envBool("COOKIE_SECURE"),
		TrustProxy:        envBool("TRUST_PROXY"),
		AllowedOrigins:    parseOrigins(os.Getenv("ALLOWED_ORIGINS")),
	}
	if c.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL belum diisi (contoh: postgres://user:pass@localhost:5432/myfinance?sslmode=disable)")
	}
	if c.Port == "" {
		c.Port = "8080"
	}
	tz := os.Getenv("TZ")
	if tz == "" {
		tz = "Asia/Jakarta"
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return nil, fmt.Errorf("TZ tidak valid: %w", err)
	}
	c.Loc = loc
	return c, nil
}
