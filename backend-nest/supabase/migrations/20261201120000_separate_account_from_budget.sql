-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Séparer un compte de mon budget (PUL-389): an account set to « Séparé du
-- budget » only moves its own value; its movements leave every budget total.
-- The side of a movement is never stored: it is read from its account.
--
-- Contract because the asset-creation function is dropped and recreated with a
-- seventh parameter; its default keeps the six-argument call of the deployed
-- API working, and an overload would make that call ambiguous. Nothing
-- deployed reads the new column.

-- Every existing account stays on the budget side (CA2).
ALTER TABLE public.asset
  ADD COLUMN separated_from_budget boolean NOT NULL DEFAULT false;

-- The setting stays editable; the table grants UPDATE column by column.
GRANT UPDATE (separated_from_budget) ON public.asset TO authenticated;

-- The default account is never separated: separating it clears the setting,
-- as archiving does (CA6). The archive function only deletes the setting
-- naming NEW.id, so it serves both triggers.
CREATE TRIGGER clear_default_account_on_separation
  AFTER UPDATE OF separated_from_budget ON public.asset
  FOR EACH ROW
  WHEN (NEW.separated_from_budget)
  EXECUTE FUNCTION public.clear_default_account_on_archive();

DROP FUNCTION public.create_asset_with_first_snapshot(
  uuid, text, text, text, boolean, text
);

CREATE FUNCTION public.create_asset_with_first_snapshot(
  p_category_id uuid,
  p_name text,
  p_currency text,
  p_direction text,
  p_in_pulpe boolean,
  p_value text,
  p_separated_from_budget boolean DEFAULT false
)
RETURNS public.asset
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_asset public.asset;
BEGIN
  INSERT INTO public.asset (
    user_id, category_id, name, currency, direction, in_pulpe, separated_from_budget
  )
  VALUES (
    (SELECT auth.uid()), p_category_id, p_name, p_currency, p_direction, p_in_pulpe,
    p_separated_from_budget
  )
  RETURNING * INTO v_asset;

  INSERT INTO public.asset_snapshot (user_id, asset_id, value)
  VALUES (v_asset.user_id, v_asset.id, p_value);

  RETURN v_asset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_asset_with_first_snapshot(
  uuid, text, text, text, boolean, text, boolean
) TO authenticated;
