package main

import (
	"bytes"
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"
	"time"
)

//go:embed all:dist
var distFS embed.FS

func spaHandler() http.Handler {
	sub, err := fs.Sub(distFS, "dist")
	if err != nil {
		panic(err)
	}
	exists := func(name string) bool {
		st, err := fs.Stat(sub, name)
		return err == nil && !st.IsDir()
	}
	serve := func(w http.ResponseWriter, r *http.Request, name string, status int) {
		b, err := fs.ReadFile(sub, name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		if strings.HasPrefix(name, "_next/static/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		if status != 200 {
			// ServeContent tidak bisa mengubah status, jadi tulis manual
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.WriteHeader(status)
			w.Write(b)
			return
		}
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(b))
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		p := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if p == "" {
			p = "index.html"
		}
		for _, c := range []string{p, p + ".html", path.Join(p, "index.html")} {
			if exists(c) {
				serve(w, r, c, 200)
				return
			}
		}
		if path.Ext(p) != "" && !strings.HasSuffix(p, ".html") { // aset yang hilang
			http.NotFound(w, r)
			return
		}
		if exists("404.html") {
			serve(w, r, "404.html", 404)
			return
		}
		if exists("index.html") {
			serve(w, r, "index.html", 200)
			return
		}
		http.NotFound(w, r)
	})
}
