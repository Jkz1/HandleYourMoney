package main

import (
	"net/http"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type categoryOut struct {
	ID      int64  `db:"id" json:"id"`
	Name    string `db:"name" json:"name"`
	Kind    string `db:"kind" json:"kind"`
	Color   string `db:"color" json:"color"`
	Icon    string `db:"icon" json:"icon"`
	TxCount int64  `db:"tx_count" json:"tx_count"`
}

func (s *Server) listCategories(w http.ResponseWriter, r *http.Request, uid int64) error {
	rows, err := s.db.Query(r.Context(), `
SELECT c.id,c.name,c.kind,c.color,c.icon,(SELECT count(*) FROM transactions t WHERE t.category_id=c.id) AS tx_count
FROM categories c WHERE c.user_id=$1 ORDER BY c.kind DESC, c.name`, uid)
	if err != nil {
		return err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[categoryOut])
	if err != nil {
		return err
	}
	if out == nil {
		out = []categoryOut{}
	}
	writeJSON(w, 200, out)
	return nil
}

type categoryIn struct {
	Name  string `json:"name"`
	Kind  string `json:"kind"`
	Color string `json:"color"`
	Icon  string `json:"icon"`
}

func (in *categoryIn) validate() error {
	var err error
	if in.Name, err = cleanName(in.Name, 50); err != nil {
		return err
	}
	if in.Kind != "income" && in.Kind != "expense" {
		return errBad("jenis kategori tidak valid")
	}
	in.Color = validColor(in.Color, "#64748b")
	if in.Icon == "" || utf8.RuneCountInString(in.Icon) > 8 {
		in.Icon = "📦"
	}
	return nil
}

func (s *Server) createCategory(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in categoryIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if err := in.validate(); err != nil {
		return err
	}
	var out categoryOut
	err := s.db.QueryRow(r.Context(), `INSERT INTO categories(user_id,name,kind,color,icon) VALUES($1,$2,$3,$4,$5) RETURNING id,name,kind,color,icon,0::bigint`,
		uid, in.Name, in.Kind, in.Color, in.Icon).Scan(&out.ID, &out.Name, &out.Kind, &out.Color, &out.Icon, &out.TxCount)
	if err != nil {
		return err
	}
	writeJSON(w, 201, out)
	return nil
}

func (s *Server) updateCategory(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in categoryIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if err := in.validate(); err != nil {
		return err
	}
	var kind string
	if err := s.db.QueryRow(r.Context(), `SELECT kind FROM categories WHERE id=$1 AND user_id=$2`, id, uid).Scan(&kind); err != nil {
		return errNotFound()
	}
	if kind != in.Kind {
		var n int
		s.db.QueryRow(r.Context(), `SELECT count(*) FROM transactions WHERE category_id=$1`, id).Scan(&n)
		if n > 0 {
			return errConflict("jenis kategori tidak bisa diubah karena sudah dipakai transaksi")
		}
	}
	var out categoryOut
	err = s.db.QueryRow(r.Context(), `UPDATE categories SET name=$1,kind=$2,color=$3,icon=$4 WHERE id=$5 AND user_id=$6
RETURNING id,name,kind,color,icon,(SELECT count(*) FROM transactions t WHERE t.category_id=categories.id)`,
		in.Name, in.Kind, in.Color, in.Icon, id, uid).Scan(&out.ID, &out.Name, &out.Kind, &out.Color, &out.Icon, &out.TxCount)
	if err != nil {
		return err
	}
	writeJSON(w, 200, out)
	return nil
}

func (s *Server) deleteCategory(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	ct, err := s.db.Exec(r.Context(), `DELETE FROM categories WHERE id=$1 AND user_id=$2`, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}
