package main

import (
	"net/http"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type goalOut struct {
	ID           int64   `db:"id" json:"id"`
	Name         string  `db:"name" json:"name"`
	TargetAmount int64   `db:"target_amount" json:"target_amount"`
	Deadline     *string `db:"deadline" json:"deadline"`
	Color        string  `db:"color" json:"color"`
	Icon         string  `db:"icon" json:"icon"`
	Note         string  `db:"note" json:"note"`
	Saved        int64   `db:"saved" json:"saved"`
}

const goalSelect = `SELECT g.id,g.name,g.target_amount,to_char(g.deadline,'YYYY-MM-DD') AS deadline,g.color,g.icon,g.note,
 COALESCE((SELECT sum(c.amount) FROM goal_contributions c WHERE c.goal_id=g.id),0)::bigint AS saved
FROM goals g WHERE g.user_id=$1 `

func (s *Server) goalsData(r *http.Request, uid int64, extra string, args ...any) ([]goalOut, error) {
	rows, err := s.db.Query(r.Context(), goalSelect+extra, append([]any{uid}, args...)...)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[goalOut])
	if out == nil {
		out = []goalOut{}
	}
	return out, err
}

func (s *Server) listGoals(w http.ResponseWriter, r *http.Request, uid int64) error {
	out, err := s.goalsData(r, uid, `ORDER BY g.id`)
	if err != nil {
		return err
	}
	writeJSON(w, 200, out)
	return nil
}

type goalIn struct {
	Name         string  `json:"name"`
	TargetAmount int64   `json:"target_amount"`
	Deadline     *string `json:"deadline"`
	Color        string  `json:"color"`
	Icon         string  `json:"icon"`
	Note         string  `json:"note"`
}

func (in *goalIn) validate() (*time.Time, error) {
	var err error
	if in.Name, err = cleanName(in.Name, 80); err != nil {
		return nil, err
	}
	if err = checkAmount(in.TargetAmount); err != nil {
		return nil, err
	}
	if in.Note, err = cleanText(in.Note, 500); err != nil {
		return nil, err
	}
	in.Color = validColor(in.Color, "#10b981")
	if in.Icon == "" || utf8.RuneCountInString(in.Icon) > 8 {
		in.Icon = "🎯"
	}
	if in.Deadline != nil && *in.Deadline != "" {
		d, err := parseDate(*in.Deadline)
		if err != nil {
			return nil, err
		}
		return &d, nil
	}
	return nil, nil
}

func (s *Server) createGoal(w http.ResponseWriter, r *http.Request, uid int64) error {
	var in goalIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	dl, err := in.validate()
	if err != nil {
		return err
	}
	var id int64
	if err := s.db.QueryRow(r.Context(), `INSERT INTO goals(user_id,name,target_amount,deadline,color,icon,note) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
		uid, in.Name, in.TargetAmount, dl, in.Color, in.Icon, in.Note).Scan(&id); err != nil {
		return err
	}
	out, err := s.goalsData(r, uid, `AND g.id=$2`, id)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 201, out[0])
	return nil
}

func (s *Server) updateGoal(w http.ResponseWriter, r *http.Request, uid int64) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in goalIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	dl, err := in.validate()
	if err != nil {
		return err
	}
	ct, err := s.db.Exec(r.Context(), `UPDATE goals SET name=$1,target_amount=$2,deadline=$3,color=$4,icon=$5,note=$6 WHERE id=$7 AND user_id=$8`,
		in.Name, in.TargetAmount, dl, in.Color, in.Icon, in.Note, id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	out, err := s.goalsData(r, uid, `AND g.id=$2`, id)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 200, out[0])
	return nil
}

func (s *Server) deleteGoal(w http.ResponseWriter, r *http.Request, uid int64) error {
	return s.simpleDelete(w, r, uid, "goals")
}

func (s *Server) simpleDelete(w http.ResponseWriter, r *http.Request, uid int64, table string) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	ct, err := s.db.Exec(r.Context(), "DELETE FROM "+table+" WHERE id=$1 AND user_id=$2", id, uid)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return errNotFound()
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}

type moneyEntry struct {
	ID     int64  `db:"id" json:"id"`
	Amount int64  `db:"amount" json:"amount"`
	Date   string `db:"date" json:"date"`
	Note   string `db:"note" json:"note"`
}

func (s *Server) listContributions(w http.ResponseWriter, r *http.Request, uid int64) error {
	gid, err := pathID(r, "id")
	if err != nil {
		return err
	}
	return s.listEntries(w, r, uid, "goal_contributions", "goal_id", gid)
}

func (s *Server) listEntries(w http.ResponseWriter, r *http.Request, uid int64, table, fk string, parent int64) error {
	rows, err := s.db.Query(r.Context(), `SELECT id,amount,to_char(date,'YYYY-MM-DD') AS date,note FROM `+table+` WHERE user_id=$1 AND `+fk+`=$2 ORDER BY date DESC, id DESC`, uid, parent)
	if err != nil {
		return err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[moneyEntry])
	if err != nil {
		return err
	}
	if out == nil {
		out = []moneyEntry{}
	}
	writeJSON(w, 200, out)
	return nil
}

type entryIn struct {
	Amount int64  `json:"amount"`
	Date   string `json:"date"`
	Note   string `json:"note"`
}

func (s *Server) addContribution(w http.ResponseWriter, r *http.Request, uid int64) error {
	gid, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in entryIn
	if err := readJSON(w, r, &in, 1<<14); err != nil {
		return err
	}
	if in.Amount == 0 || in.Amount > maxAmount || in.Amount < -maxAmount {
		return errBad("jumlah tidak valid")
	}
	d, err := parseDate(in.Date)
	if err != nil {
		return err
	}
	note, err := cleanText(in.Note, 300)
	if err != nil {
		return err
	}
	var saved int64
	if err := s.db.QueryRow(r.Context(), `SELECT COALESCE(sum(amount),0) FROM goal_contributions WHERE goal_id=$1 AND user_id=$2`, gid, uid).Scan(&saved); err != nil {
		return err
	}
	if in.Amount < 0 && saved+in.Amount < 0 {
		return errBad("penarikan melebihi saldo target")
	}
	var exists bool
	if err := s.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM goals WHERE id=$1 AND user_id=$2)`, gid, uid).Scan(&exists); err != nil || !exists {
		return errNotFound()
	}
	if _, err := s.db.Exec(r.Context(), `INSERT INTO goal_contributions(user_id,goal_id,amount,date,note) VALUES($1,$2,$3,$4,$5)`, uid, gid, in.Amount, d, note); err != nil {
		return err
	}
	out, err := s.goalsData(r, uid, `AND g.id=$2`, gid)
	if err != nil || len(out) == 0 {
		return err
	}
	writeJSON(w, 201, out[0])
	return nil
}

func (s *Server) deleteContribution(w http.ResponseWriter, r *http.Request, uid int64) error {
	return s.simpleDelete(w, r, uid, "goal_contributions")
}
