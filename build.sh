#!/usr/bin/env bash
# Build frontend (Next.js static export), tanam ke binary Go, lalu kompilasi.
# Pemakaian:  ./build.sh              -> bin/myfinance-linux-amd64 (+ arm64 + windows)
#             ./build.sh native       -> hanya untuk mesin ini
#             ./build.sh linux/arm64  -> satu target tertentu (GOOS/GOARCH)
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${VERSION:-$(date +%Y.%m.%d)}"

echo "==> Build frontend"
(cd web && { [ -d node_modules ] || npm ci; } && NEXT_TELEMETRY_DISABLED=1 npx next build)

echo "==> Salin ke api/dist"
find api/dist -mindepth 1 ! -name .gitkeep -delete
cp -r web/out/. api/dist/

echo "==> Kompilasi Go"
mkdir -p bin
cd api
build() { # os arch outfile
  CGO_ENABLED=0 GOOS=$1 GOARCH=$2 go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o "../bin/$3" .
  echo "    bin/$3"
}
if [ "${1:-}" = "native" ]; then
  build "$(go env GOOS)" "$(go env GOARCH)" myfinance
elif [[ "${1:-}" == */* ]]; then
  os="${1%/*}"; arch="${1#*/}"
  ext=""; [ "$os" = windows ] && ext=".exe"
  build "$os" "$arch" "myfinance-$os-$arch$ext"
else
  build linux amd64 myfinance-linux-amd64
  build linux arm64 myfinance-linux-arm64
  build windows amd64 myfinance-windows-amd64.exe
fi
