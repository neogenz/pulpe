-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Ne pas compter l'argent séparé dans une comparaison (PUL-391 CA1): the
-- comparison never follows a separated account. Separating a followed account
-- stops following it, and any write that would follow a separated account
-- leaves it unfollowed. Bringing it back to the budget does not follow it
-- again.
--
-- Contract only because the trigger function is revoked, which the expand
-- checker refuses. The API refuses to follow a separated account before a
-- request reaches this trigger; the trigger keeps the rule for any other
-- write, next to `clear_default_account_on_separation`.

-- Invoker rights: it only rewrites the row being written.
CREATE OR REPLACE FUNCTION public.stop_following_separated_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
BEGIN
  NEW.in_pulpe := false;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.stop_following_separated_account()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER stop_following_separated_account
  BEFORE INSERT OR UPDATE OF in_pulpe, separated_from_budget ON public.asset
  FOR EACH ROW
  WHEN (NEW.separated_from_budget AND NEW.in_pulpe)
  EXECUTE FUNCTION public.stop_following_separated_account();

-- Accounts separated before the trigger existed.
UPDATE public.asset
SET in_pulpe = false
WHERE separated_from_budget AND in_pulpe;
