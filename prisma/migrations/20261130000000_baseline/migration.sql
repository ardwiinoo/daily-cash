-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "auth_lookup" BYTEA NOT NULL,
    "auth_hash" TEXT NOT NULL,
    "tz" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6),
    "disabled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "device_label" TEXT,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vault" (
    "user_id" UUID NOT NULL,
    "blob" BYTEA NOT NULL,
    "version" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vault_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_on" DATE NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "key_version" SMALLINT NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminders" (
    "user_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "time_local" TEXT NOT NULL DEFAULT '20:00',
    "days" SMALLINT NOT NULL DEFAULT 127,
    "last_sent_on" DATE,

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "device_label" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_ok_at" TIMESTAMPTZ(6),

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invites" (
    "token_hash" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_by" UUID,
    "used_at" TIMESTAMPTZ(6),

    CONSTRAINT "invites_pkey" PRIMARY KEY ("token_hash")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_auth_lookup_key" ON "users"("auth_lookup");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "entries_user_id_occurred_on_idx" ON "entries"("user_id", "occurred_on");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault" ADD CONSTRAINT "vault_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- =====================================================================
-- Bagian tangan (bukan hasil Prisma): batasan, RLS, fungsi sempit, GRANT.
-- Lihat PRD bagian 5 dan docs/DECISIONS.md.
-- Prasyarat: role aplikasi `dailycash_app` sudah dibuat oleh pemilik
-- (docs/DEPLOY.md). Migrasi dijalankan oleh role lain yang memiliki tabel.
-- =====================================================================

-- Pagar: role aplikasi harus ada, bukan superuser, tanpa BYPASSRLS,
-- tanpa hak membuat role/database, dan bukan pemilik tabel.
DO $$
DECLARE r pg_roles%ROWTYPE;
BEGIN
  SELECT * INTO r FROM pg_roles WHERE rolname = 'dailycash_app';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Role dailycash_app belum dibuat. Lihat docs/DEPLOY.md langkah database dan role.';
  END IF;
  IF r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb THEN
    RAISE EXCEPTION 'Role dailycash_app terlalu berhak (superuser/BYPASSRLS/CREATEROLE/CREATEDB).';
  END IF;
  IF pg_has_role(current_user, 'dailycash_app', 'MEMBER') THEN
    RAISE EXCEPTION 'Migrasi tidak boleh dijalankan oleh role aplikasi.';
  END IF;
END $$;

-- Batasan nilai (pertahanan kedua; validasi utama di aplikasi).
ALTER TABLE "entries"
  ADD CONSTRAINT "entries_ciphertext_size" CHECK (octet_length("ciphertext") BETWEEN 1 AND 4096),
  ADD CONSTRAINT "entries_key_version_pos" CHECK ("key_version" > 0);
ALTER TABLE "vault"
  ADD CONSTRAINT "vault_blob_size" CHECK (octet_length("blob") BETWEEN 1 AND 65536),
  ADD CONSTRAINT "vault_version_pos" CHECK ("version" >= 0);
ALTER TABLE "reminders"
  ADD CONSTRAINT "reminders_time_fmt" CHECK ("time_local" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "reminders_days_mask" CHECK ("days" BETWEEN 0 AND 127);
ALTER TABLE "users"
  ADD CONSTRAINT "users_tz_not_empty" CHECK (length("tz") > 0),
  ADD CONSTRAINT "users_auth_lookup_len" CHECK (octet_length("auth_lookup") BETWEEN 16 AND 64);
ALTER TABLE "sessions"
  ADD CONSTRAINT "sessions_token_hash_len" CHECK (octet_length("token_hash") = 32);

-- ---------------------------------------------------------------------
-- Row-Level Security (entries, vault, reminders, push_subscriptions).
-- `sessions`, `users`, `invites` TIDAK memakai RLS (PRD bagian 5).
--
-- Perhatian: setelah set_config(..., true) selesai, setting bernilai ''
-- (bukan NULL) di koneksi yang sama. Maka NULLIF(..., '') wajib, agar
-- "tanpa app.user_id" = nol baris, bukan galat cast uuid.
-- ---------------------------------------------------------------------

-- True hanya bila dipanggil sebagai pemilik tabel (yaitu di dalam fungsi
-- SECURITY DEFINER di bawah, atau saat migrasi). Role aplikasi bukan pemilik.
CREATE FUNCTION app_is_owner() RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT current_user = pg_get_userbyid(c.relowner)
  FROM pg_class c WHERE c.oid = 'public.users'::regclass
$$;

CREATE FUNCTION app_current_user_id() RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

ALTER TABLE "entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "entries" FORCE ROW LEVEL SECURITY;
ALTER TABLE "vault" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vault" FORCE ROW LEVEL SECURITY;
ALTER TABLE "reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminders" FORCE ROW LEVEL SECURITY;
ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_subscriptions" FORCE ROW LEVEL SECURITY;

CREATE POLICY user_isolation ON "entries"
  USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
CREATE POLICY user_isolation ON "vault"
  USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
CREATE POLICY user_isolation ON "reminders"
  USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
CREATE POLICY user_isolation ON "push_subscriptions"
  USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());

-- FORCE RLS juga berlaku untuk pemilik; fungsi sempit (berjalan sebagai
-- pemilik) membutuhkan jalur ini. Role aplikasi tidak melewatinya.
CREATE POLICY owner_functions ON "entries" USING (app_is_owner()) WITH CHECK (app_is_owner());
CREATE POLICY owner_functions ON "vault" USING (app_is_owner()) WITH CHECK (app_is_owner());
CREATE POLICY owner_functions ON "reminders" USING (app_is_owner()) WITH CHECK (app_is_owner());
CREATE POLICY owner_functions ON "push_subscriptions" USING (app_is_owner()) WITH CHECK (app_is_owner());

-- ---------------------------------------------------------------------
-- Fungsi SECURITY DEFINER yang sempit.
-- search_path dikunci; semua nama tabel diberi skema.
-- ---------------------------------------------------------------------

-- Pencarian sesi dari cookie (sebelum user_id diketahui).
CREATE FUNCTION session_lookup(p_token_hash bytea)
RETURNS TABLE (session_id uuid, user_id uuid, created_at timestamptz, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT s.id, s.user_id, s.created_at, s.expires_at
  FROM public.sessions s
  JOIN public.users u ON u.id = s.user_id
  WHERE s.token_hash = p_token_hash
    AND s.expires_at > now()
    AND NOT u.disabled
$$;

-- Penjadwal pengingat: langganan milik pengguna yang jatuh tempo "sekarang".
-- Jatuh tempo = aktif, hari terpilih, waktu lokal dalam jendela 30 menit sejak
-- jam pengingat, belum dikirim hari ini, dan belum ada entri hari ini
-- (hanya metadata: ada/tidak). Tidak mengembalikan isi tabel lain.
CREATE FUNCTION reminders_due(p_now timestamptz)
RETURNS TABLE (user_id uuid, local_date date, endpoint text, p256dh text, auth text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.user_id, l.lt::date, ps.endpoint, ps.p256dh, ps.auth
  FROM public.reminders r
  JOIN public.users u ON u.id = r.user_id AND NOT u.disabled
  JOIN pg_catalog.pg_timezone_names z ON z.name = u.tz
  CROSS JOIN LATERAL (SELECT (p_now AT TIME ZONE z.name) AS lt) l
  JOIN public.push_subscriptions ps ON ps.user_id = r.user_id
  WHERE r.enabled
    AND ((r.days >> (extract(isodow FROM l.lt)::int - 1)) & 1) = 1
    AND l.lt >= (l.lt::date + r.time_local::time)
    AND l.lt <  (l.lt::date + r.time_local::time) + interval '30 minutes'
    AND r.last_sent_on IS DISTINCT FROM l.lt::date
    AND NOT EXISTS (
      SELECT 1 FROM public.entries e
      WHERE e.user_id = r.user_id AND e.occurred_on = l.lt::date
    )
$$;

-- Klaim atomik "sekali per hari per pengguna": true bila berhasil diklaim.
CREATE FUNCTION reminder_mark_sent(p_user_id uuid, p_local_date date)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH u AS (
    UPDATE public.reminders
       SET last_sent_on = p_local_date
     WHERE user_id = p_user_id
       AND last_sent_on IS DISTINCT FROM p_local_date
       AND p_local_date BETWEEN (now()::date - 1) AND (now()::date + 1)
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM u)
$$;

-- Hapus langganan mati (respons 404/410 dari layanan push).
CREATE FUNCTION push_subscription_delete(p_endpoint text)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH d AS (DELETE FROM public.push_subscriptions WHERE endpoint = p_endpoint RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM d)
$$;

-- Tandai langganan berhasil dikirimi.
CREATE FUNCTION push_subscription_ok(p_endpoint text)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH u AS (UPDATE public.push_subscriptions SET last_ok_at = now() WHERE endpoint = p_endpoint RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM u)
$$;

-- ---------------------------------------------------------------------
-- GRANT: hanya yang diperlukan role aplikasi.
-- ---------------------------------------------------------------------
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO dailycash_app;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM dailycash_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON "users" TO dailycash_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "entries", "vault", "reminders", "push_subscriptions" TO dailycash_app;
GRANT SELECT, INSERT, UPDATE ON "invites" TO dailycash_app;
-- sessions: tanpa SELECT pada token_hash dan tanpa UPDATE selain masa pakai.
GRANT INSERT, DELETE ON "sessions" TO dailycash_app;
GRANT SELECT ("id", "user_id", "created_at", "last_used_at", "expires_at", "device_label") ON "sessions" TO dailycash_app;
GRANT UPDATE ("last_used_at", "expires_at") ON "sessions" TO dailycash_app;

REVOKE ALL ON FUNCTION app_is_owner(), app_current_user_id(),
  session_lookup(bytea), reminders_due(timestamptz), reminder_mark_sent(uuid, date),
  push_subscription_delete(text), push_subscription_ok(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_is_owner(), app_current_user_id(),
  session_lookup(bytea), reminders_due(timestamptz), reminder_mark_sent(uuid, date),
  push_subscription_delete(text), push_subscription_ok(text) TO dailycash_app;
