#!/usr/bin/env bash
# Dijalankan DI VPS oleh appleboy/ssh-action (kunci SSH khusus deploy, secret VPS_SSH_KEY).
# CI memanggil: bash ./remote-deploy.sh <sha> dari folder APP_DIR. Skrip ini:
#   1. memvalidasi SHA,
#   2. mengambil kode deploy/ pada SHA itu,
#   3. menarik image,
#   4. menjalankan MIGRASI lebih dulu; bila gagal => berhenti, versi lama tetap jalan,
#   5. mengganti aplikasi, menunggu healthy; bila tidak healthy => kembali ke versi lama.
#
# Salin berkas ini ke APP_DIR/remote-deploy.sh (di luar checkout git, supaya
# perubahan di repo tidak otomatis mengubah apa yang dijalankan CI).
# Tidak mencetak isi .env.
set -euo pipefail

BASE="${KAS_BASE:-$(cd "$(dirname "$0")" && pwd)}"
REPO="$BASE/repo"
ENV_FILE="$BASE/.env"
LAST="$BASE/.last_good_tag"

SHA="${1:-${SSH_ORIGINAL_COMMAND:-}}"
if ! [[ "$SHA" =~ ^[0-9a-f]{40}$ ]]; then
  echo "SHA tidak valid" >&2
  exit 2
fi

[ -f "$ENV_FILE" ] || { echo ".env tidak ada di $ENV_FILE" >&2; exit 2; }

git -C "$REPO" fetch --quiet origin
git -C "$REPO" checkout --quiet --detach "$SHA"

export IMAGE_TAG="$SHA"
DC=(docker compose --env-file "$ENV_FILE" -f "$REPO/deploy/docker-compose.yml")

echo "== tarik image $SHA"
"${DC[@]}" pull app
"${DC[@]}" --profile tools pull migrate

echo "== migrasi (sebelum versi baru melayani lalu lintas)"
if ! "${DC[@]}" --profile tools run --rm migrate; then
  echo "MIGRASI GAGAL: deploy dibatalkan, versi lama tetap berjalan." >&2
  exit 1
fi

echo "== ganti aplikasi"
"${DC[@]}" up -d app

echo "== tunggu healthy"
CID="$("${DC[@]}" ps -q app)"
for _ in $(seq 1 40); do
  status="$(docker inspect -f '{{.State.Health.Status}}' "$CID" 2>/dev/null || echo none)"
  if [ "$status" = "healthy" ]; then
    echo "$SHA" > "$LAST"
    echo "DEPLOY OK: $SHA"
    exit 0
  fi
  sleep 3
done

echo "Aplikasi tidak healthy dalam 2 menit." >&2
# Cetak log kontainer yang gagal SEBELUM rollback (setelah rollback kontainer ini hilang). Log aplikasi
# berisi kejadian terstruktur, bukan isi .env atau data pengguna.
echo "== docker logs --tail 80 (versi $SHA yang gagal)" >&2
docker logs --tail 80 "$CID" >&2 2>&1 || echo "(log tidak tersedia)" >&2
echo "== akhir log" >&2
if [ -f "$LAST" ]; then
  PREV="$(cat "$LAST")"
  echo "Kembali ke versi sebelumnya: $PREV" >&2
  export IMAGE_TAG="$PREV"
  git -C "$REPO" checkout --quiet --detach "$PREV" || true
  "${DC[@]}" up -d app || true
fi
exit 1
