-- Read-only pre-check for the sign-up screen: can this invite be used right now?
-- Same predicate as register_user, without the row lock. Additive and backward compatible.
CREATE FUNCTION invite_valid(p_invite_hash text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM "invites" i
    WHERE i."token_hash" = p_invite_hash AND i."used_at" IS NULL AND i."expires_at" > now()
  )
$$;

REVOKE ALL ON FUNCTION invite_valid(text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kas_app') THEN
    EXECUTE format('GRANT EXECUTE ON FUNCTION invite_valid(text) TO kas_app');
  END IF;
END
$$;
