
-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "auth_lookup" TEXT NOT NULL,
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
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vault_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_on" DATE NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminders" (
    "user_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "time_local" TEXT NOT NULL DEFAULT '20:00',
    "days" INTEGER NOT NULL DEFAULT 127,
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
    "token_hash" TEXT NOT NULL,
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


-- ---------------------------------------------------------------------------
-- Size limits (platform spec: ciphertext <= 4 KB, vault <= 64 KB)
-- ---------------------------------------------------------------------------
ALTER TABLE "entries" ADD CONSTRAINT "entries_ciphertext_size" CHECK (octet_length("ciphertext") <= 4096);
ALTER TABLE "vault"   ADD CONSTRAINT "vault_blob_size"        CHECK (octet_length("blob") <= 65536);

-- ---------------------------------------------------------------------------
-- Row-level security. FORCE applies the policies to the table owner as well.
-- The setting is an empty string (not NULL) after a transaction ends, hence NULLIF.
-- ---------------------------------------------------------------------------
ALTER TABLE "users"              ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users"              FORCE  ROW LEVEL SECURITY;
ALTER TABLE "sessions"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sessions"           FORCE  ROW LEVEL SECURITY;
ALTER TABLE "vault"              ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vault"              FORCE  ROW LEVEL SECURITY;
ALTER TABLE "entries"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "entries"            FORCE  ROW LEVEL SECURITY;
ALTER TABLE "reminders"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminders"          FORCE  ROW LEVEL SECURITY;
ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_subscriptions" FORCE  ROW LEVEL SECURITY;
ALTER TABLE "invites"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invites"            FORCE  ROW LEVEL SECURITY;

CREATE POLICY users_own ON "users"
  USING ("id" = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("id" = NULLIF(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY sessions_own ON "sessions"
  USING ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY vault_own ON "vault"
  USING ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY entries_own ON "entries"
  USING ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY reminders_own ON "reminders"
  USING ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY push_subscriptions_own ON "push_subscriptions"
  USING ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid);

-- "invites" has no policy: the application role sees nothing and writes nothing directly.
-- Invite handling arrives with narrow SECURITY DEFINER functions in change auth-e2ee.

-- The session-lookup function runs as the migration owner. Allow that role (only) to read
-- sessions and users without an identity, so the function can resolve a token to its user.
DO $$
BEGIN
  EXECUTE format('CREATE POLICY sessions_lookup ON "sessions" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY users_lookup ON "users" FOR SELECT TO %I USING (true)', current_user);
END
$$;

-- ---------------------------------------------------------------------------
-- Narrow cross-user access: resolve a hashed session token to its user id.
-- ---------------------------------------------------------------------------
CREATE FUNCTION find_session(p_token_hash bytea) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT s."user_id"
  FROM "sessions" s
  JOIN "users" u ON u."id" = s."user_id"
  WHERE s."token_hash" = p_token_hash
    AND s."expires_at" > now()
    AND NOT u."disabled"
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION find_session(bytea) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Grants for the application role (created outside migrations, e.g. by newdb.sh).
-- The role must be named kas_app, without SUPERUSER or BYPASSRLS.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kas_app') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA public TO kas_app');
    EXECUTE format('GRANT SELECT, UPDATE ON "users" TO kas_app');
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON "sessions", "vault", "entries", "reminders", "push_subscriptions" TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION find_session(bytea) TO kas_app');
  END IF;
END
$$;
