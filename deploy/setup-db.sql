-- Jalankan sebagai superuser PostgreSQL di homeserver Anda:
--   sudo -u postgres psql -f setup-db.sql
-- GANTI password di bawah sebelum menjalankan.
CREATE USER myfinance WITH PASSWORD 'GANTI_PASSWORD_INI';
CREATE DATABASE myfinance OWNER myfinance;
