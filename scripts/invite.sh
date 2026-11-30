#!/usr/bin/env bash
# Membuat undangan sekali pakai (berlaku 7 hari) dan mencetak tautan pendaftaran.
# Dijalankan PEMILIK di VPS. Hanya HASH token (SHA-256) yang disimpan di basis data;
# token polos hanya muncul di tautan yang dicetak di sini (tidak dicatat di mana pun).
#
# Pemakaian:
#   /srv/kas/repo/scripts/invite.sh              # buat dan simpan
#   /srv/kas/repo/scripts/invite.sh --dry-run    # cetak tautan dan SQL, tanpa menyimpan
#
# Variabel (opsional):
#   KAS_BASE        folder aplikasi (bawaan /srv/kas); dibaca hanya APP_ORIGIN dari .env
#   PG_CONTAINER    nama kontainer Postgres (bawaan: postgres)
#   PG_ADMIN_USER   superuser untuk psql (bawaan: postgres)
#   PG_DATABASE     bawaan: dailycash
#   INVITE_DAYS     masa berlaku, bawaan 7
set -euo pipefail

BASE="${KAS_BASE:-/srv/kas}"
PG_CONTAINER="${PG_CONTAINER:-postgres}"
PG_ADMIN_USER="${PG_ADMIN_USER:-postgres}"
PG_DATABASE="${PG_DATABASE:-dailycash}"
DAYS="${INVITE_DAYS:-7}"
DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

[[ "$DAYS" =~ ^[0-9]+$ ]] || { echo "INVITE_DAYS harus angka" >&2; exit 2; }

# Alamat dasar: hanya baris APP_ORIGIN dari .env (tidak membaca rahasia lain).
ORIGIN="${APP_ORIGIN:-}"
if [ -z "$ORIGIN" ] && [ -f "$BASE/.env" ]; then
  ORIGIN="$(grep -E '^APP_ORIGIN=' "$BASE/.env" | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
fi
ORIGIN="${ORIGIN%/}"
[ -n "$ORIGIN" ] || { echo "APP_ORIGIN belum diatur (di $BASE/.env atau lingkungan)" >&2; exit 2; }

# Token 256 bit, base64url tanpa padding (43 karakter).
TOKEN="$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')"
# SHA-256 dari string token (UTF-8), heksa; sama dengan hashToken() di aplikasi.
HASH="$(printf '%s' "$TOKEN" | openssl dgst -sha256 -binary | od -An -tx1 | tr -d ' \n')"
[[ "$HASH" =~ ^[0-9a-f]{64}$ ]] || { echo "gagal menghitung hash" >&2; exit 1; }

SQL="INSERT INTO invites (token_hash, expires_at) VALUES (decode('$HASH','hex'), now() + interval '$DAYS days');"

if [ "$DRY" = "1" ]; then
  echo "SQL: $SQL"
else
  printf '%s\n' "$SQL" | docker exec -i "$PG_CONTAINER" psql -U "$PG_ADMIN_USER" -d "$PG_DATABASE" -v ON_ERROR_STOP=1 -q >/dev/null
fi

echo "Undangan berlaku $DAYS hari, sekali pakai:"
echo "$ORIGIN/daftar?i=$TOKEN"
