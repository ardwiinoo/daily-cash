-- auth-e2ee: additive only (the previous app version keeps working during and after this migration).

ALTER TABLE "users"   ADD COLUMN "is_owner" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "invites" ADD COLUMN "created_by" UUID;
ALTER TABLE "invites" ADD COLUMN "grants_owner" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "invites" ADD CONSTRAINT "invites_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL;

-- The migration owner runs the SECURITY DEFINER functions below. These policies are granted TO
-- that role only, so the application role still sees nothing in `invites` and cannot insert or
-- delete users on its own. Each function narrows what the owner may do.
DO $$
BEGIN
  EXECUTE format('CREATE POLICY users_register ON "users" FOR INSERT TO %I WITH CHECK (true)', current_user);
  EXECUTE format('CREATE POLICY users_delete_owner ON "users" FOR DELETE TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY invites_owner ON "invites" FOR ALL TO %I USING (true) WITH CHECK (true)', current_user);
END
$$;

-- ---------------------------------------------------------------------------
-- Sign-up: consume a valid invite and create the user in one step. Any failure raises the same
-- error (P0001 'signup_failed') so callers can answer uniformly. Parallel callers on one invite
-- serialize on the row lock; only one succeeds.
-- ---------------------------------------------------------------------------
CREATE FUNCTION register_user(p_invite_hash text, p_auth_lookup text, p_auth_hash text, p_tz text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_owner boolean;
  v_id uuid;
BEGIN
  SELECT i."grants_owner" INTO v_owner
  FROM "invites" i
  WHERE i."token_hash" = p_invite_hash AND i."used_at" IS NULL AND i."expires_at" > now()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'signup_failed' USING ERRCODE = 'P0001';
  END IF;
  BEGIN
    INSERT INTO "users" ("auth_lookup", "auth_hash", "tz", "is_owner")
    VALUES (p_auth_lookup, p_auth_hash, COALESCE(NULLIF(p_tz, ''), 'Asia/Jakarta'), v_owner)
    RETURNING "id" INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'signup_failed' USING ERRCODE = 'P0001';
  END;
  UPDATE "invites" SET "used_by" = v_id, "used_at" = now() WHERE "token_hash" = p_invite_hash;
  RETURN v_id;
END
$$;

-- Sign-in lookup: the caller has no identity yet, so this is the only way to reach the row.
CREATE FUNCTION login_lookup(p_auth_lookup text)
RETURNS TABLE (id uuid, auth_hash text, disabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT u."id", u."auth_hash", u."disabled" FROM "users" u WHERE u."auth_lookup" = p_auth_lookup LIMIT 1
$$;

-- Owner-only invites. The check uses the identity set by withUser, not a caller argument.
CREATE FUNCTION create_invite(p_token_hash text)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
  v_exp timestamptz := now() + interval '7 days';
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = v_uid AND u."is_owner" AND NOT u."disabled") THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  INSERT INTO "invites" ("token_hash", "expires_at", "created_by") VALUES (p_token_hash, v_exp, v_uid);
  RETURN v_exp;
END
$$;

-- Lists the owner's own invites without ever exposing a token or its hash.
CREATE FUNCTION list_invites()
RETURNS TABLE (created_at timestamptz, expires_at timestamptz, used boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = v_uid AND u."is_owner" AND NOT u."disabled") THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT i."created_at", i."expires_at", (i."used_at" IS NOT NULL)
    FROM "invites" i WHERE i."created_by" = v_uid ORDER BY i."created_at" DESC LIMIT 50;
END
$$;

-- Deletes the acting user; foreign keys cascade to sessions, vault, entries, reminders, pushes.
CREATE FUNCTION delete_my_account()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  DELETE FROM "users" WHERE "id" = v_uid;
END
$$;

REVOKE ALL ON FUNCTION register_user(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION login_lookup(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION create_invite(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION list_invites() FROM PUBLIC;
REVOKE ALL ON FUNCTION delete_my_account() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kas_app') THEN
    EXECUTE format('GRANT EXECUTE ON FUNCTION register_user(text, text, text, text) TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION login_lookup(text) TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION create_invite(text) TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION list_invites() TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION delete_my_account() TO kas_app');
  END IF;
END
$$;
