-- Daily reminder scheduler. Additive only: new SECURITY DEFINER functions and owner-only policies.
-- The application role still sees nothing across users; the functions below are the only cross-user paths.

-- The migration owner runs the functions. These policies are granted TO that role only (never to kas_app).
DO $$
BEGIN
  EXECUTE format('CREATE POLICY reminders_owner_scan ON "reminders" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY reminders_owner_mark ON "reminders" FOR UPDATE TO %I USING (true) WITH CHECK (true)', current_user);
  EXECUTE format('CREATE POLICY push_owner_scan ON "push_subscriptions" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY push_owner_update ON "push_subscriptions" FOR UPDATE TO %I USING (true) WITH CHECK (true)', current_user);
  EXECUTE format('CREATE POLICY push_owner_drop ON "push_subscriptions" FOR DELETE TO %I USING (true)', current_user);
  -- Only the existence of a row dated "today" is looked at; nothing readable is returned.
  EXECUTE format('CREATE POLICY entries_owner_exists ON "entries" FOR SELECT TO %I USING (true)', current_user);
END
$$;

-- Claims every reminder that is due at p_now (atomically, once per local day) and returns the devices to notify.
-- A reminder is due when it is on, today is a selected weekday (bit 0 = Sunday), it was not sent today,
-- and the user's local time is within [time_local, time_local + 120 minutes] without crossing local midnight.
-- The day is marked as sent first (at most once). It is marked and skipped when an entry dated today exists.
CREATE FUNCTION claim_due_reminders(p_now timestamptz)
RETURNS TABLE (o_user_id uuid, o_sub_id uuid, o_endpoint text, o_p256dh text, o_auth text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  rec record;
  lt timestamp;
  mins int;
  start_min int;
BEGIN
  FOR rec IN
    SELECT r."user_id" AS uid, r."time_local" AS tl, r."days" AS dys, r."last_sent_on" AS last_on, u."tz" AS tz
    FROM "reminders" r
    JOIN "users" u ON u."id" = r."user_id"
    WHERE r."enabled" AND NOT u."disabled"
    FOR UPDATE OF r SKIP LOCKED
  LOOP
    BEGIN
      lt := p_now AT TIME ZONE rec.tz;
    EXCEPTION WHEN OTHERS THEN
      CONTINUE; -- an unknown zone never stops the others
    END;
    CONTINUE WHEN rec.last_on IS NOT DISTINCT FROM lt::date;
    CONTINUE WHEN (rec.dys & (1 << extract(dow FROM lt)::int)) = 0;
    mins := extract(hour FROM lt)::int * 60 + extract(minute FROM lt)::int;
    start_min := split_part(rec.tl, ':', 1)::int * 60 + split_part(rec.tl, ':', 2)::int;
    CONTINUE WHEN mins < start_min OR mins > least(start_min + 120, 1439);

    UPDATE "reminders" SET "last_sent_on" = lt::date WHERE "user_id" = rec.uid;
    CONTINUE WHEN EXISTS (SELECT 1 FROM "entries" e WHERE e."user_id" = rec.uid AND e."occurred_on" = lt::date);

    RETURN QUERY
      SELECT s."user_id", s."id", s."endpoint", s."p256dh", s."auth"
      FROM "push_subscriptions" s
      WHERE s."user_id" = rec.uid;
  END LOOP;
END
$$;

-- One subscription by id: remove a dead one, or stamp a successful send.
CREATE FUNCTION drop_push(p_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$ DELETE FROM "push_subscriptions" WHERE "id" = p_id $$;

CREATE FUNCTION push_ok(p_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$ UPDATE "push_subscriptions" SET "last_ok_at" = now() WHERE "id" = p_id $$;

-- A browser profile signed in to a second account keeps the same endpoint: the new owner takes it over.
CREATE FUNCTION release_push(p_endpoint text) RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$ DELETE FROM "push_subscriptions" WHERE "endpoint" = p_endpoint $$;

REVOKE ALL ON FUNCTION claim_due_reminders(timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION release_push(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION drop_push(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION push_ok(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kas_app') THEN
    EXECUTE format('GRANT EXECUTE ON FUNCTION claim_due_reminders(timestamptz) TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION drop_push(uuid) TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION release_push(text) TO kas_app');
    EXECUTE format('GRANT EXECUTE ON FUNCTION push_ok(uuid) TO kas_app');
  END IF;
END
$$;
