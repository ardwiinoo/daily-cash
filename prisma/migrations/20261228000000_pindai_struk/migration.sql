-- Daily receipt-scan counters. Additive only. No receipt content: a day, a number, and (per user) the user id.

CREATE TABLE "scan_usage_day" (
    "day" DATE NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "scan_usage_day_pkey" PRIMARY KEY ("day"),
    CONSTRAINT "scan_usage_day_used" CHECK ("used" >= 0)
);

CREATE TABLE "scan_usage_user" (
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "scan_usage_user_pkey" PRIMARY KEY ("user_id", "day"),
    CONSTRAINT "scan_usage_user_used" CHECK ("used" >= 0),
    CONSTRAINT "scan_usage_user_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "scan_usage_day"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE "scan_usage_day"  FORCE  ROW LEVEL SECURITY;
ALTER TABLE "scan_usage_user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "scan_usage_user" FORCE  ROW LEVEL SECURITY;

-- A user may look at their own count only. There is no write policy or grant for the application role.
CREATE POLICY scan_usage_user_own ON "scan_usage_user" FOR SELECT
  USING ("user_id" = NULLIF(current_setting('app.user_id', true), '')::uuid);

-- The functions below run as the migration owner. These policies are for that role only.
DO $$
BEGIN
  EXECUTE format('CREATE POLICY scan_usage_day_owner ON "scan_usage_day" TO %I USING (true) WITH CHECK (true)', current_user);
  EXECUTE format('CREATE POLICY scan_usage_user_owner ON "scan_usage_user" TO %I USING (true) WITH CHECK (true)', current_user);
END
$$;

-- Takes one scan for the current user, or nothing at all. The shared row is always locked before the user's row.
CREATE FUNCTION scan_take(p_now timestamptz, p_cap int, p_user_cap int)
RETURNS TABLE (o_result text, o_day date, o_used int, o_user_used int)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
  v_day date := (p_now AT TIME ZONE 'Asia/Jakarta')::date;
  v_used int;
  v_mine int;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'no identity'; END IF;
  INSERT INTO "scan_usage_day" ("day") VALUES (v_day) ON CONFLICT DO NOTHING;
  SELECT d."used" INTO v_used FROM "scan_usage_day" d WHERE d."day" = v_day FOR UPDATE;
  INSERT INTO "scan_usage_user" ("user_id", "day") VALUES (v_user, v_day) ON CONFLICT DO NOTHING;
  SELECT u."used" INTO v_mine FROM "scan_usage_user" u WHERE u."user_id" = v_user AND u."day" = v_day FOR UPDATE;

  IF v_used >= p_cap THEN
    RETURN QUERY SELECT 'global'::text, v_day, v_used, v_mine;
    RETURN;
  END IF;
  IF v_mine >= p_user_cap THEN
    RETURN QUERY SELECT 'user'::text, v_day, v_used, v_mine;
    RETURN;
  END IF;

  UPDATE "scan_usage_day" SET "used" = "used" + 1 WHERE "day" = v_day;
  UPDATE "scan_usage_user" SET "used" = "used" + 1 WHERE "user_id" = v_user AND "day" = v_day;
  DELETE FROM "scan_usage_day" WHERE "day" < v_day - 7;
  DELETE FROM "scan_usage_user" WHERE "day" < v_day - 7;
  RETURN QUERY SELECT 'ok'::text, v_day, v_used + 1, v_mine + 1;
END
$$;

-- Gives one scan back to the current user, on the day it was taken. Nothing happens when the user has none that day.
CREATE FUNCTION scan_refund(p_day date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'no identity'; END IF;
  PERFORM 1 FROM "scan_usage_day" WHERE "day" = p_day FOR UPDATE;
  UPDATE "scan_usage_user" SET "used" = "used" - 1 WHERE "user_id" = v_user AND "day" = p_day AND "used" > 0;
  IF FOUND THEN
    UPDATE "scan_usage_day" SET "used" = "used" - 1 WHERE "day" = p_day AND "used" > 0;
  END IF;
END
$$;

-- Today's counts for the current user, and when the next day starts.
CREATE FUNCTION scan_quota(p_now timestamptz)
RETURNS TABLE (o_used int, o_user_used int, o_resets_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
  v_day date := (p_now AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'no identity'; END IF;
  RETURN QUERY SELECT
    COALESCE((SELECT d."used" FROM "scan_usage_day" d WHERE d."day" = v_day), 0),
    COALESCE((SELECT u."used" FROM "scan_usage_user" u WHERE u."user_id" = v_user AND u."day" = v_day), 0),
    (v_day + 1)::timestamp AT TIME ZONE 'Asia/Jakarta';
END
$$;

REVOKE ALL ON FUNCTION scan_take(timestamptz, int, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION scan_refund(date) FROM PUBLIC;
REVOKE ALL ON FUNCTION scan_quota(timestamptz) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kas_app') THEN
    EXECUTE format('GRANT SELECT ON "scan_usage_user" TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION scan_take(timestamptz, int, int) TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION scan_refund(date) TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION scan_quota(timestamptz) TO kas_app');
  END IF;
END
$$;
