-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- « Cet argent compte-t-il déjà dans ton budget ? » (PUL-393): a funded
-- separated account answered « Oui » records, instead of its creation line, a
-- checked one-off Dépense of the current month « Versée sur » the new account
-- from its source, in the same transaction as the account. « Son argent est
-- sur » (PUL-391) is written at creation from its own argument, never derived
-- from the source.
--
-- Contract because the asset-creation function is dropped and recreated with
-- two more parameters and needs a GRANT EXECUTE, which the expand checker
-- refuses. The six named arguments of the v0.67.0 API and the nine of the
-- branch still resolve through the defaults.

-- Dropped, not overloaded: two signatures would make the shorter calls
-- ambiguous.
DROP FUNCTION public.create_asset_with_first_snapshot(
  uuid, text, text, text, boolean, text, boolean, uuid, text
);

CREATE FUNCTION public.create_asset_with_first_snapshot(
  p_category_id uuid,
  p_name text,
  p_currency text,
  p_direction text,
  p_in_pulpe boolean,
  p_value text,
  p_separated_from_budget boolean DEFAULT false,
  p_funded_from_asset_id uuid DEFAULT NULL,
  p_funded_amount text DEFAULT NULL,
  p_holding_account_id uuid DEFAULT NULL,
  p_funding_budget_id uuid DEFAULT NULL
)
RETURNS public.asset
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_asset public.asset;
BEGIN
  IF (p_funded_from_asset_id IS NULL) <> (p_funded_amount IS NULL) THEN
    RAISE EXCEPTION 'funding needs an account and an amount'
      USING ERRCODE = '22023';
  END IF;
  IF p_funding_budget_id IS NOT NULL AND p_funded_from_asset_id IS NULL THEN
    RAISE EXCEPTION 'budget funding needs a source account'
      USING ERRCODE = '22023';
  END IF;

  -- The link trigger clears a holding account on an account of the budget.
  INSERT INTO public.asset (
    user_id, category_id, name, currency, direction, in_pulpe,
    separated_from_budget, holding_account_id
  )
  VALUES (
    (SELECT auth.uid()), p_category_id, p_name, p_currency, p_direction, p_in_pulpe,
    p_separated_from_budget, p_holding_account_id
  )
  RETURNING * INTO v_asset;

  INSERT INTO public.asset_snapshot (user_id, asset_id, value)
  VALUES (v_asset.user_id, v_asset.id, p_value);

  IF p_funding_budget_id IS NOT NULL THEN
    -- The line triggers, then RLS, refuse another user's budget.
    -- shortcut: the value engine counts only what is checked strictly after an entry, read at the millisecond; move the entry instead if the engine reads microseconds one day.
    INSERT INTO public.budget_line (
      budget_id, name, kind, recurrence, amount, account_id, asset_id, checked_at
    )
    VALUES (
      p_funding_budget_id, p_name, 'expense', 'one_off', p_funded_amount,
      p_funded_from_asset_id, v_asset.id, now() + interval '1 millisecond'
    );
  ELSIF p_funded_from_asset_id IS NOT NULL THEN
    -- now() is the transaction's instant, so the creation line lands exactly
    -- on the starting entry, which is what lets the new account count it.
    INSERT INTO public.asset_transfer (
      user_id, from_asset_id, to_asset_id, amount, transferred_at, is_creation
    )
    VALUES (
      v_asset.user_id, p_funded_from_asset_id, v_asset.id, p_funded_amount, now(), true
    );
  END IF;

  RETURN v_asset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_asset_with_first_snapshot(
  uuid, text, text, text, boolean, text, boolean, uuid, text, uuid, uuid
) TO authenticated;
