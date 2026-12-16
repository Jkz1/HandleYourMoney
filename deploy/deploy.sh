#!/usr/bin/env bash
# Dijalankan DI SERVER oleh CI (user deploy). Mengganti binary secara atomik,
# restart service, cek /healthz, dan otomatis rollback bila gagal.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/myfinance}"
SERVICE="${SERVICE:-myfinance}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8080/healthz}"
SYSTEMCTL="${SYSTEMCTL:-sudo -n /usr/bin/systemctl}"
WAIT="${WAIT:-30}"

cd "$APP_DIR"
[ -f myfinance.new ] || { echo "myfinance.new tidak ditemukan di $APP_DIR" >&2; exit 1; }
chmod 755 myfinance.new

# Pastikan binary baru benar-benar bisa dijalankan sebelum menyentuh yang lama.
NEW_VER="$(./myfinance.new version)" || { echo "binary baru tidak bisa dijalankan" >&2; rm -f myfinance.new; exit 1; }
echo "==> versi baru: $NEW_VER"

had_prev=0
if [ -f myfinance ]; then
  cp -p myfinance myfinance.prev
  had_prev=1
fi

mv -f myfinance.new myfinance          # rename atomik (satu filesystem)
echo "==> restart $SERVICE"
$SYSTEMCTL restart "$SERVICE"

for i in $(seq 1 "$WAIT"); do
  if curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1; then
    echo "==> sehat setelah ${i}s, deploy selesai ($NEW_VER)"
    exit 0
  fi
  sleep 1
done

echo "!! health check gagal setelah ${WAIT}s" >&2
if [ "$had_prev" = 1 ]; then
  echo "!! rollback ke versi sebelumnya" >&2
  mv -f myfinance.prev myfinance
  $SYSTEMCTL restart "$SERVICE" || true
else
  echo "!! tidak ada versi sebelumnya untuk rollback" >&2
fi
echo "--- log terakhir ---" >&2
sudo -n /usr/bin/journalctl -u "$SERVICE" -n 30 --no-pager >&2 2>/dev/null || true
exit 1
