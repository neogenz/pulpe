-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- « Son argent est sur » (PUL-391): a separated account can name the budget
-- account its money sits on at the bank. The link is the user's own data,
-- never guessed: the migration writes no row. Which accounts may hold
-- (own, active, budget side, same currency) is the API's list; the database
-- keeps the owner and clears the link when either account changes side.
--
-- Contract only because the two trigger functions are revoked, which the
-- expand checker refuses. v0.67.0 never reads nor writes the column.

ALTER TABLE public.asset ADD COLUMN holding_account_id uuid;

-- Composite key: the holder is one of the same user's accounts, with no
-- trigger; deleting it empties only the link.
ALTER TABLE public.asset
  ADD CONSTRAINT asset_holding_account_fkey
    FOREIGN KEY (holding_account_id, user_id)
    REFERENCES public.asset (id, user_id)
    ON DELETE SET NULL (holding_account_id),
  ADD CONSTRAINT asset_holding_account_not_self
    CHECK (holding_account_id <> id);

CREATE INDEX asset_holding_account_id_idx
  ON public.asset (holding_account_id) WHERE holding_account_id IS NOT NULL;

-- The table grants UPDATE column by column.
GRANT UPDATE (holding_account_id) ON public.asset TO authenticated;

-- An account back in the budget holds no link: its money is the budget's
-- again. Invoker rights: it only rewrites the row being written.
CREATE FUNCTION public.clear_holding_account_in_budget()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
BEGIN
  NEW.holding_account_id := NULL;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_holding_account_in_budget()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER clear_holding_account_in_budget
  BEFORE INSERT OR UPDATE OF separated_from_budget, holding_account_id
  ON public.asset
  FOR EACH ROW
  WHEN (NOT NEW.separated_from_budget AND NEW.holding_account_id IS NOT NULL)
  EXECUTE FUNCTION public.clear_holding_account_in_budget();

-- A holder that leaves the budget can no longer hold budget money. Invoker
-- rights: the rows it clears are the same user's, under RLS.
CREATE FUNCTION public.release_held_accounts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
BEGIN
  UPDATE public.asset
  SET holding_account_id = NULL
  WHERE holding_account_id = NEW.id AND user_id = NEW.user_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.release_held_accounts()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER release_held_accounts
  AFTER UPDATE OF separated_from_budget ON public.asset
  FOR EACH ROW
  WHEN (NEW.separated_from_budget AND NOT OLD.separated_from_budget)
  EXECUTE FUNCTION public.release_held_accounts();
