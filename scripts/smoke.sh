#!/usr/bin/env bash
# Smoke test kontainer: Postgres sekali pakai -> role -> migrasi (image migrate)
# -> aplikasi (image runner, non-root, read-only) -> /api/healthz 200.
# Hanya data/kata sandi sintetis. Dipakai lokal dan di CI.
#
# Pemakaian: scripts/smoke.sh <image-app> <image-migrate>
set -euo pipefail
export MSYS_NO_PATHCONV=1

APP_IMAGE="${1:?image app}"
MIGRATE_IMAGE="${2:?image migrate}"
SUFFIX="$RANDOM$RANDOM"
NET="kas-smoke-$SUFFIX"
PG="kas-smoke-pg-$SUFFIX"
APP="kas-smoke-app-$SUFFIX"
PGPASS="smoke_pg_pw"

cleanup() {
  docker rm -f "$APP" "$PG" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$NET" >/dev/null
docker run -d --name "$PG" --network "$NET" -e POSTGRES_PASSWORD="$PGPASS" postgres:17-alpine >/dev/null

echo "== menunggu Postgres"
for _ in $(seq 1 60); do
  docker exec "$PG" pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 1
done
sleep 2 # init selesai (pg_isready bisa true sebelum restart init)
for _ in $(seq 1 30); do
  docker exec "$PG" psql -U postgres -c "select 1" >/dev/null 2>&1 && break
  sleep 1
done

echo "== buat role dan database (seperti docs/DEPLOY.md)"
docker exec -i "$PG" psql -U postgres -v ON_ERROR_STOP=1 >/dev/null <<SQL
CREATE ROLE dailycash_migrate LOGIN PASSWORD 'mig_smoke_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE dailycash_app LOGIN PASSWORD 'app_smoke_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE dailycash OWNER dailycash_migrate;
REVOKE CONNECT ON DATABASE dailycash FROM PUBLIC;
GRANT CONNECT ON DATABASE dailycash TO dailycash_app;
SQL

echo "== migrasi dari database kosong"
docker run --rm --network "$NET" \
  -e MIGRATE_DATABASE_URL="postgres://dailycash_migrate:mig_smoke_pw@$PG:5432/dailycash" \
  "$MIGRATE_IMAGE"

# Pasangan VAPID sintetis yang VALID (bukan PUSH_FAKE): memaksa jalur pengirim nyata (web-push) di build
# produksi. Regresi Fase 5: impor web-push bernilai undefined dan server mati saat penjadwal dimulai.
# (dibuat dengan node:crypto saja: job image tidak menjalankan npm ci)
VAPID=$(node -e '
const c = require("node:crypto");
const k = c.generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" });
const b = (x) => Buffer.from(x, "base64url");
console.log(Buffer.concat([Buffer.from([4]), b(k.x), b(k.y)]).toString("base64url") + " " + k.d);
')
VAPID_PUB="${VAPID%% *}"
VAPID_PRIV="${VAPID##* }"

echo "== jalankan aplikasi (non-root, read-only, tanpa capability)"
docker run -d --name "$APP" --network "$NET" \
  --read-only --tmpfs /tmp --tmpfs /app/.next/cache \
  --cap-drop ALL --security-opt no-new-privileges:true --memory 320m \
  -e DATABASE_URL="postgres://dailycash_app:app_smoke_pw@$PG:5432/dailycash" \
  -e NODE_OPTIONS=--max-old-space-size=224 \
  -e VAPID_PUBLIC_KEY="$VAPID_PUB" -e VAPID_PRIVATE_KEY="$VAPID_PRIV" -e VAPID_SUBJECT="mailto:smoke@example.test" \
  "$APP_IMAGE" >/dev/null

echo "== pemeriksaan"
UID_IN=$(docker exec "$APP" id -u)
[ "$UID_IN" != "0" ] || { echo "GAGAL: kontainer berjalan sebagai root"; exit 1; }
echo "uid di kontainer: $UID_IN (non-root)"

ok=0
for _ in $(seq 1 40); do
  code=$(docker exec "$APP" node -e "fetch('http://127.0.0.1:3003/api/healthz').then(r=>console.log(r.status)).catch(()=>console.log(0))" 2>/dev/null || echo 0)
  if [ "$code" = "200" ]; then ok=1; break; fi
  sleep 1
done
if [ "$ok" != "1" ]; then
  echo "GAGAL: /api/healthz tidak 200 (terakhir: $code)"
  docker logs "$APP" 2>&1 | tail -30
  exit 1
fi
echo "/api/healthz => 200"

# Penjadwal pengingat harus naik dengan pengirim push NYATA (bukan PUSH_FAKE).
LOGS=$(docker logs "$APP" 2>&1)
if ! echo "$LOGS" | grep -q '"scheduler_started"' || echo "$LOGS" | grep -q 'scheduler_start"'; then
  echo "GAGAL: penjadwal pengingat tidak mulai dengan benar"
  echo "$LOGS" | tail -30
  exit 1
fi
echo "penjadwal pengingat aktif (pengirim web-push nyata)"

# Role aplikasi: DB turun harus menghasilkan 503, bukan 200 palsu
docker stop "$PG" >/dev/null
sleep 2
code=$(docker exec "$APP" node -e "fetch('http://127.0.0.1:3003/api/healthz').then(r=>console.log(r.status)).catch(()=>console.log(0))")
[ "$code" = "503" ] || { echo "GAGAL: tanpa DB seharusnya 503, dapat $code"; exit 1; }
echo "tanpa DB => 503 (benar)"

echo "SMOKE OK"
