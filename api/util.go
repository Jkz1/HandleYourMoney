package main

import (
	"strings"
	"time"
	"unicode/utf8"
)

const dateFmt = "2006-01-02"

func (s *Server) today() time.Time {
	n := time.Now().In(s.cfg.Loc)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, time.UTC)
}

func parseDate(v string) (time.Time, error) {
	t, err := time.Parse(dateFmt, strings.TrimSpace(v))
	if err != nil {
		return t, errBad("tanggal tidak valid (format YYYY-MM-DD)")
	}
	if t.Year() < 1970 || t.Year() > 2200 {
		return t, errBad("tanggal di luar jangkauan")
	}
	return t, nil
}

func parseMonth(v string) (time.Time, error) {
	t, err := time.Parse("2006-01", strings.TrimSpace(v))
	if err != nil {
		return t, errBad("bulan tidak valid (format YYYY-MM)")
	}
	return t, nil
}

func monthRange(t time.Time) (time.Time, time.Time) { // [awal, awal bulan berikutnya)
	st := time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
	return st, st.AddDate(0, 1, 0)
}

func daysIn(y int, m time.Month) int {
	return time.Date(y, m+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

func addMonths(d time.Time, n, anchorDay int) time.Time {
	total := int(d.Month()) - 1 + n
	y := d.Year() + total/12
	m := total % 12
	if m < 0 {
		m += 12
		y--
	}
	mo := time.Month(m + 1)
	day := anchorDay
	if dm := daysIn(y, mo); day > dm {
		day = dm
	}
	return time.Date(y, mo, day, 0, 0, 0, 0, time.UTC)
}

func advance(d time.Time, freq string, n, anchorDay int) time.Time {
	switch freq {
	case "daily":
		return d.AddDate(0, 0, n)
	case "weekly":
		return d.AddDate(0, 0, 7*n)
	case "yearly":
		return addMonths(d, 12*n, anchorDay)
	default:
		return addMonths(d, n, anchorDay)
	}
}

func cleanText(s string, max int) (string, error) {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > max {
		return "", errBad("teks terlalu panjang")
	}
	return s, nil
}

func cleanName(s string, max int) (string, error) {
	s, err := cleanText(s, max)
	if err != nil {
		return "", err
	}
	if s == "" {
		return "", errBad("nama wajib diisi")
	}
	return s, nil
}

func validColor(c, def string) string {
	if len(c) == 7 && c[0] == '#' {
		for _, ch := range c[1:] {
			if !strings.ContainsRune("0123456789abcdefABCDEF", ch) {
				return def
			}
		}
		return c
	}
	return def
}

func cleanTags(in []string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, t := range in {
		t = strings.ToLower(strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(t), "#")))
		if t == "" || utf8.RuneCountInString(t) > 30 || seen[t] {
			continue
		}
		seen[t] = true
		out = append(out, t)
		if len(out) == 10 {
			break
		}
	}
	return out
}

const maxAmount = 9_000_000_000_000 // 9 triliun

func checkAmount(a int64) error {
	if a <= 0 || a > maxAmount {
		return errBad("jumlah harus lebih dari 0 dan wajar")
	}
	return nil
}

func sprintfSQL(format string, extra string) string {
	return strings.Replace(format, "%s", extra, 1)
}
