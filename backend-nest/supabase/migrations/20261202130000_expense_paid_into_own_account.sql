-- pulpe:migration-phase expand
-- Noter un versement sur un compte séparé (PUL-392 CA4, CA5, CA14): a Dépense
-- can be « Versée sur » an account I own, so the guard of `asset_id` keeps only
-- the rules that do not depend on the side: the account belongs to the line's
-- owner, and a debt links to an expense only. Which accounts a form may offer
-- is the API's rule, checked when the choice is set or changed.
--
-- CREATE OR REPLACE keeps the owner, the revoked grants and both triggers.

CREATE OR REPLACE FUNCTION public.enforce_asset_line_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_owner_id uuid;
  v_direction text;
BEGIN
  IF NEW.asset_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'budget_line' THEN
    SELECT mb.user_id
    INTO v_owner_id
    FROM public.monthly_budget mb
    WHERE mb.id = NEW.budget_id;
  ELSIF TG_TABLE_NAME = 'template_line' THEN
    SELECT t.user_id
    INTO v_owner_id
    FROM public.template t
    WHERE t.id = NEW.template_id;
  ELSE
    RAISE EXCEPTION 'Unsupported asset link table: %', TG_TABLE_NAME
      USING ERRCODE = 'P0001';
  END IF;

  SELECT a.direction
  INTO v_direction
  FROM public.asset a
  WHERE a.id = NEW.asset_id
    AND a.user_id = v_owner_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asset access denied'
      USING ERRCODE = 'P0001';
  END IF;

  -- Only an expense links to a debt; any kind links to an asset I own.
  IF v_direction = 'owe' AND NEW.kind <> 'expense'::public.transaction_kind THEN
    RAISE EXCEPTION 'Asset direction does not match the line kind'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;
