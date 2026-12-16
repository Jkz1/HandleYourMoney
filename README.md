# myFinance — aplikasi keuangan pribadi

Backend **Go**, frontend **Next.js** (di-build statis lalu ditanam ke dalam binary Go), database **PostgreSQL**.
Hasil akhirnya **satu file binary** — tanpa Node.js, tanpa Docker di server.

## Fitur

| Area | Isi |
|---|---|
| **Dashboard** | Kekayaan bersih, pemasukan/pengeluaran bulan ini vs bulan lalu, rasio tabungan, donat per kategori, arus kas 6 bulan, pengeluaran harian, ringkasan anggaran, jadwal tagihan, transaksi terbaru, target, utang-piutang |
| **Transaksi** | Pemasukan, pengeluaran, **transfer antar akun**; kategori, catatan, tag; filter (rentang waktu, jenis, akun, kategori, tag, kata kunci), urut, paginasi, hapus massal; **impor CSV** dan **ekspor CSV** |
| **Akun** | Tunai, bank, e-wallet, kartu kredit, investasi; saldo awal; saldo dihitung otomatis; arsipkan |
| **Anggaran** | Batas per kategori per bulan, progres & peringatan terlampaui, salin dari bulan lalu |
| **Transaksi berulang** | Harian/mingguan/bulanan/tahunan; posting otomatis atau perlu konfirmasi; lewati; jeda |
| **Target tabungan** | Target + tenggat, setor/tarik, riwayat, estimasi setoran per bulan |
| **Utang & piutang** | Pokok, jatuh tempo, cicilan/pembayaran, status lunas |
| **Laporan** | Arus kas harian/bulanan, rincian kategori, kekayaan bersih 12 bulan, 10 pengeluaran terbesar, cetak |
| **Lainnya** | Mode gelap, responsif (HP & desktop), ganti password, ekspor cadangan JSON, hapus semua data |

Semua nominal disimpan sebagai **bilangan bulat rupiah** (bukan desimal) sehingga tidak ada galat pembulatan.

## Memasang di Ubuntu server

Binary yang dipakai: `myfinance-linux-amd64` (PC/server biasa) atau `myfinance-linux-arm64` (Raspberry Pi / ARM).

### 1. Siapkan database (di PostgreSQL homeserver Anda)

Edit password di `deploy/setup-db.sql`, lalu:

```bash
sudo -u postgres psql -f deploy/setup-db.sql
```

Tabel dibuat otomatis oleh aplikasi saat pertama kali dijalankan (migrasi tertanam di binary).

### 2. Pasang binary

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin myfinance
sudo mkdir -p /opt/myfinance
sudo install -m 755 myfinance-linux-amd64 /opt/myfinance/myfinance
sudo install -m 600 -o root deploy/myfinance.env.example /etc/myfinance.env
sudo nano /etc/myfinance.env        # isi DATABASE_URL dengan password dari langkah 1
```

### 3. Jalankan sebagai service

```bash
sudo cp deploy/myfinance.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now myfinance
sudo systemctl status myfinance
journalctl -u myfinance -f          # lihat log
```

Buka `http://IP-SERVER:8080`. **Pengguna pertama yang mendaftar menjadi pemilik akun**; setelah itu
pendaftaran ditutup (kecuali `ALLOW_REGISTRATION=true`).

### 4. HTTPS (disarankan jika diakses dari luar rumah)

Letakkan di belakang reverse proxy, mis. Caddy:

```
myfinance.contoh.id {
    reverse_proxy localhost:8080
}
```

lalu di `/etc/myfinance.env` isi `COOKIE_SECURE=true` dan `TRUST_PROXY=true`.
Jangan membuka port 8080 langsung ke internet tanpa HTTPS.

### Konfigurasi (environment variable)

| Variabel | Default | Keterangan |
|---|---|---|
| `DATABASE_URL` | — (wajib) | `postgres://user:pass@host:5432/myfinance?sslmode=disable` |
| `PORT` | `8080` | Port HTTP |
| `TZ` | `Asia/Jakarta` | Zona waktu untuk "hari ini" dan transaksi berulang |
| `ALLOW_REGISTRATION` | `false` | Izinkan pendaftaran pengguna tambahan |
| `COOKIE_SECURE` | `false` | `true` bila lewat HTTPS |
| `TRUST_PROXY` | `false` | `true` bila di belakang reverse proxy tepercaya |
| `ALLOWED_ORIGINS` | kosong | Origin tepercaya tambahan, dipisah koma. Hanya perlu saat frontend dev berjalan terpisah, mis. `http://localhost:3000` (lihat Pengembangan) |

### Operasional

```bash
# Lupa password
sudo bash -c 'set -a; . /etc/myfinance.env; /opt/myfinance/myfinance passwd email@anda.com PasswordBaru123'

# Cadangan lengkap (jadwalkan dengan cron)
pg_dump -U myfinance -h localhost myfinance | gzip > myfinance-$(date +%F).sql.gz

# Pulihkan
gunzip -c myfinance-2026-12-15.sql.gz | psql -U myfinance -h localhost myfinance

# Pembaruan: ganti binary lalu restart (migrasi baru otomatis dijalankan)
sudo install -m 755 myfinance-linux-amd64 /opt/myfinance/myfinance && sudo systemctl restart myfinance
```

## CI/CD (GitHub Actions + Tailscale)

Dua workflow di `.github/workflows/`:

- **`ci.yml`** — pada setiap pull request: `gofmt`, `go vet`, tes backend (dengan PostgreSQL sementara milik CI), type-check dan build frontend.
- **`deploy.yml`** — pada push ke `main`: jalankan CI, build binary, sambung ke Tailscale, unggah binary + `deploy.sh` ke server lewat SSH, lalu `deploy.sh` mengganti binary secara atomik, restart service, cek `/healthz`, dan **rollback otomatis** bila gagal.

### Secret di GitHub (Settings → Secrets and variables → Actions)

| Secret | Isi |
|---|---|
| `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET` | OAuth client Tailscale (scope `auth_keys` write, tag `tag:ci`) |
| `SERVER_HOST` | Nama MagicDNS / IP Tailscale homeserver |
| `SERVER_USER` | `deploy` (user khusus di bawah) |
| `SERVER_SSH_KEY` | Private key SSH milik user `deploy` |

Buat juga *environment* bernama `production` (Settings → Environments); di sana Anda bisa menambah persetujuan manual sebelum deploy.
Rahasia aplikasi (password database dll.) **tetap hanya di `/etc/myfinance.env` pada server**, tidak masuk GitHub.

### Persiapan satu kali di server

```bash
# user khusus deploy (tanpa hak lain), dan folder aplikasi yang bisa ditulis user itu
sudo useradd --create-home --shell /bin/bash deploy
sudo chown deploy:myfinance /opt/myfinance && sudo chmod 755 /opt/myfinance

# izinkan HANYA restart service ini
sudo install -m 440 deploy/sudoers-deploy /etc/sudoers.d/myfinance-deploy
sudo visudo -cf /etc/sudoers.d/myfinance-deploy

# pasang public key untuk user deploy
sudo -u deploy mkdir -p ~deploy/.ssh && sudo -u deploy tee -a ~deploy/.ssh/authorized_keys < kunci-deploy.pub
sudo chmod 700 ~deploy/.ssh && sudo chmod 600 ~deploy/.ssh/authorized_keys
```

Di ACL Tailscale, izinkan `tag:ci` mengakses server Anda pada port 22 (dan tag-kan server bila perlu).
Untuk homeserver ARM, ubah `GOARCH: amd64` menjadi `arm64` di `deploy.yml`.

## Format CSV (impor/ekspor)

Header yang dikenali: `tanggal`, `jumlah` (wajib), `jenis` (`pemasukan`/`pengeluaran`/`transfer`), `akun`, `akun_tujuan`, `kategori`, `catatan`, `tag`.
Tanggal `YYYY-MM-DD` atau `DD/MM/YYYY`; jumlah boleh `1.500.000` atau `Rp 1,500,000`. Bila `jenis` kosong, jumlah negatif dianggap pengeluaran.
Akun dan kategori yang belum ada dibuat otomatis. Hasil **Ekspor CSV** bisa dipakai ulang sebagai contoh format.

## Pengembangan

Kebutuhan: Go ≥ 1.24, Node ≥ 20, PostgreSQL.

```bash
./build.sh            # build frontend + kompilasi linux amd64, linux arm64, windows -> bin/
./build.sh native     # hanya untuk mesin ini -> bin/myfinance

# tes backend (MENGHAPUS isi schema public pada database yang dituju — pakai database khusus tes!)
cd api && TEST_DATABASE_URL="postgres://user:pass@localhost:5432/myfinance_test?sslmode=disable" go test ./...

# mode dev dengan hot reload: terminal 1 jalankan backend, terminal 2 jalankan frontend
# ALLOWED_ORIGINS wajib diisi alamat frontend dev, kalau tidak, login dan semua simpan/ubah/hapus ditolak 403 "origin tidak diizinkan"
cd api && DATABASE_URL=... ALLOWED_ORIGINS=http://localhost:3000 go run .
cd web && npm install && npm run dev      # http://localhost:3000, /api diteruskan ke :8080
```

Struktur:

```
api/            backend Go (net/http, pgx) + migrasi SQL + tes integrasi
  migrations/   skema database (tertanam di binary)
  dist/         hasil build frontend (diisi build.sh, tertanam di binary)
web/            frontend Next.js (App Router, Tailwind, Recharts)
deploy/         contoh service systemd, env, dan SQL pembuatan database
build.sh        skrip build
```

## Keamanan

- Password di-hash **bcrypt**; sesi memakai token acak (hanya hash-nya disimpan di database), cookie `HttpOnly` + `SameSite=Strict`.
- Pembatas percobaan login (10 kali / 15 menit per IP); ganti password mengakhiri sesi lain.
- Semua query memakai parameter (anti SQL injection) dan selalu dibatasi per pengguna.
- Perlindungan CSRF: wajib `Content-Type: application/json` dan pemeriksaan `Origin`.
- Ekspor CSV menetralkan sel yang diawali `= + - @` (formula injection).
- Header keamanan (CSP, `X-Frame-Options`, `nosniff`).

## Batasan yang perlu Anda ketahui

- **Rupiah saja** — belum ada multi-mata uang.
- **Setoran target tabungan dan pembayaran utang/piutang dicatat terpisah dari saldo akun.** Bila uangnya berpindah dari/ke akun tertentu, catat juga sebagai transaksi.
- **Belum ada fitur pulihkan dari cadangan JSON.** Cadangan JSON adalah salinan data untuk Anda simpan/baca; untuk pemulihan gunakan `pg_dump`/`psql` seperti di atas.
- Tidak ada notifikasi (email/push) untuk tagihan; hanya tampil di Dashboard dan halaman Berulang.
- Transaksi berulang otomatis diproses saat aplikasi berjalan dan setiap 30 menit; jika server mati, transaksi yang terlewat diposting menyusul saat server hidup lagi.
- Daftar pustaka frontend (Next.js 15) membawa peringatan `npm audit` pada PostCSS yang hanya dipakai saat *build* (bukan bagian dari aplikasi yang berjalan).
