-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Virements entre mes comptes (PUL-393): a transfer moves money between two of
-- my accounts without touching the budget, and a separated account can be
-- created with money from a budget account (its creation line). Plus the
-- rekey v5 that re-encrypts transfer amounts.
--
-- Contract because the API grants are revoked below, the asset-creation
-- function is dropped and recreated with two more parameters, and both
-- functions need a GRANT EXECUTE, which the expand checker refuses. v0.67.0
-- never writes this table, calls the creation function with six named
-- arguments (still resolved by the defaults) and rekeys through v4, which
-- keeps working for everyone until a transfer exists.

-- ---------------------------------------------------------------------------
-- 1. Table, RLS, grants
-- ---------------------------------------------------------------------------

CREATE TABLE public.asset_transfer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- NULL once that account is deleted: the other account keeps the line.
  from_asset_id uuid,
  to_asset_id uuid,
  -- AES-256-GCM ciphertext, encrypted through ENCRYPTION_PORT, in the currency
  -- of both accounts. An empty string would look like no amount to the rekey
  -- and block every PIN change, hence the check.
  amount text NOT NULL CHECK (btrim(amount) <> ''),
  transferred_at timestamptz NOT NULL DEFAULT now(),
  -- The line that funded the creation of its « Vers » account.
  is_creation boolean NOT NULL DEFAULT false,
  CONSTRAINT asset_transfer_distinct_accounts CHECK (from_asset_id <> to_asset_id),
  -- Composite keys: both accounts belong to the transfer's owner, with no
  -- trigger; deleting one empties only its own column and keeps user_id.
  CONSTRAINT asset_transfer_from_fkey FOREIGN KEY (from_asset_id, user_id)
    REFERENCES public.asset (id, user_id) ON DELETE SET NULL (from_asset_id),
  CONSTRAINT asset_transfer_to_fkey FOREIGN KEY (to_asset_id, user_id)
    REFERENCES public.asset (id, user_id) ON DELETE SET NULL (to_asset_id)
);

CREATE INDEX asset_transfer_user_id_transferred_at_idx
  ON public.asset_transfer (user_id, transferred_at);
CREATE INDEX asset_transfer_from_asset_id_idx ON public.asset_transfer (from_asset_id);
CREATE INDEX asset_transfer_to_asset_id_idx ON public.asset_transfer (to_asset_id);

ALTER TABLE public.asset_transfer ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own asset transfers" ON public.asset_transfer
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can create own asset transfers" ON public.asset_transfer
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can update own asset transfers" ON public.asset_transfer
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete own asset transfers" ON public.asset_transfer
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

REVOKE ALL ON public.asset_transfer FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.asset_transfer TO authenticated;
-- Only what the API edits: a PATCH sent straight to PostgREST must not move a
-- line to another owner or turn it into a creation line.
GRANT UPDATE (from_asset_id, to_asset_id, amount, transferred_at)
  ON public.asset_transfer TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Funded creation: the account, its starting entry and its creation line
-- ---------------------------------------------------------------------------

-- Dropped, not overloaded: two signatures would make the six-argument call of
-- the deployed API ambiguous.
DROP FUNCTION public.create_asset_with_first_snapshot(
  uuid, text, text, text, boolean, text, boolean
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
  p_funded_amount text DEFAULT NULL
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

  -- now() is the transaction's instant, so the creation line lands exactly on
  -- the starting entry, which is what lets the new account count it.
  IF p_funded_from_asset_id IS NOT NULL THEN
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
  uuid, text, text, text, boolean, text, boolean, uuid, text
) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Rekey v5: v4 plus transfers, and fail-closed v4
-- ---------------------------------------------------------------------------

-- Same security mode as v4: SECURITY DEFINER with an empty search_path, run by
-- service_role only. Locks are always taken plan withdrawals, then asset
-- snapshots, then user_reconciliation, then asset_transfer, in v1 to v5, so
-- the five entry points cannot deadlock.
CREATE FUNCTION public.rekey_user_encrypted_data_with_asset_transfers(
  p_user_id uuid,
  p_asset_transfers jsonb DEFAULT '[]'::jsonb,
  p_starting_amount text DEFAULT NULL,
  p_asset_snapshots jsonb DEFAULT '[]'::jsonb,
  p_plan_withdrawals jsonb DEFAULT '[]'::jsonb,
  p_budget_lines jsonb DEFAULT '[]'::jsonb,
  p_transactions jsonb DEFAULT '[]'::jsonb,
  p_template_lines jsonb DEFAULT '[]'::jsonb,
  p_savings_goals jsonb DEFAULT '[]'::jsonb,
  p_monthly_budgets jsonb DEFAULT '[]'::jsonb,
  p_key_check text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_expected_plans integer := jsonb_array_length(p_plan_withdrawals);
  v_expected_snapshots integer := jsonb_array_length(p_asset_snapshots);
  v_expected_amounts integer := (p_starting_amount IS NOT NULL)::integer;
  v_expected_transfers integer := jsonb_array_length(p_asset_transfers);
  v_rows integer;
BEGIN
  LOCK TABLE public.savings_goal_plan_withdrawal
    IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.asset_snapshot IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.user_reconciliation IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.asset_transfer IN SHARE ROW EXCLUSIVE MODE;

  -- The shared historical core deliberately receives no canary. key_check is
  -- written only after the four newer tables have passed their assertions.
  PERFORM public.rekey_user_encrypted_data_core(
    p_user_id,
    p_budget_lines,
    p_transactions,
    p_template_lines,
    p_savings_goals,
    p_monthly_budgets,
    NULL
  );

  -- The backend read its payload before these locks existed, so a row
  -- committed in between would otherwise keep its old-DEK ciphertext while
  -- key_check moves on. Under the lock the count is authoritative, and
  -- key_check is still unwritten, so a stale payload fails the whole rekey.
  SELECT count(*) INTO v_rows
  FROM public.savings_goal_plan_withdrawal w
  WHERE w.user_id = p_user_id;
  IF v_rows <> v_expected_plans THEN
    RAISE EXCEPTION 'rekey: savings_goal_plan_withdrawal holds % rows, payload carries %',
      v_rows, v_expected_plans USING ERRCODE = 'P0001';
  END IF;

  IF v_expected_plans > 0 THEN
    UPDATE public.savings_goal_plan_withdrawal w
    SET amount = item.amount
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS item(id uuid, amount text)
    WHERE w.id = item.id AND w.user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected_plans THEN
      RAISE EXCEPTION 'rekey: savings_goal_plan_withdrawal expected % rows, got %',
        v_expected_plans, v_rows USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT count(*) INTO v_rows
  FROM public.asset_snapshot s
  WHERE s.user_id = p_user_id;
  IF v_rows <> v_expected_snapshots THEN
    RAISE EXCEPTION 'rekey: asset_snapshot holds % rows, payload carries %',
      v_rows, v_expected_snapshots USING ERRCODE = 'P0001';
  END IF;

  IF v_expected_snapshots > 0 THEN
    UPDATE public.asset_snapshot s
    SET value = item.value
    FROM jsonb_to_recordset(p_asset_snapshots)
      AS item(id uuid, value text)
    WHERE s.id = item.id AND s.user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected_snapshots THEN
      RAISE EXCEPTION 'rekey: asset_snapshot expected % rows, got %',
        v_expected_snapshots, v_rows USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- One row per person, keyed by p_user_id: the payload carries its starting
  -- amount or NULL, and the count under the lock catches a stale read.
  SELECT count(*) INTO v_rows
  FROM public.user_reconciliation r
  WHERE r.user_id = p_user_id AND r.starting_amount IS NOT NULL;
  IF v_rows <> v_expected_amounts THEN
    RAISE EXCEPTION 'rekey: user_reconciliation holds % starting amounts, payload carries %',
      v_rows, v_expected_amounts USING ERRCODE = 'P0001';
  END IF;

  IF v_expected_amounts > 0 THEN
    UPDATE public.user_reconciliation r
    SET starting_amount = p_starting_amount
    WHERE r.user_id = p_user_id;
  END IF;

  -- Every transfer counts, those whose accounts were deleted included: their
  -- amount is still ciphertext under the old key.
  SELECT count(*) INTO v_rows
  FROM public.asset_transfer t
  WHERE t.user_id = p_user_id;
  IF v_rows <> v_expected_transfers THEN
    RAISE EXCEPTION 'rekey: asset_transfer holds % rows, payload carries %',
      v_rows, v_expected_transfers USING ERRCODE = 'P0001';
  END IF;

  IF v_expected_transfers > 0 THEN
    UPDATE public.asset_transfer t
    SET amount = item.amount
    FROM jsonb_to_recordset(p_asset_transfers)
      AS item(id uuid, amount text)
    WHERE t.id = item.id AND t.user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected_transfers THEN
      RAISE EXCEPTION 'rekey: asset_transfer expected % rows, got %',
        v_expected_transfers, v_rows USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_key_check IS NOT NULL THEN
    UPDATE public.user_encryption_key
    SET key_check = p_key_check, updated_at = now()
    WHERE user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 1 THEN
      RAISE EXCEPTION 'rekey: key_check update expected 1 row, got %', v_rows
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
END;
$$;

ALTER FUNCTION public.rekey_user_encrypted_data_with_asset_transfers(
  uuid, jsonb, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text
) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.rekey_user_encrypted_data_with_asset_transfers(
  uuid, jsonb, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rekey_user_encrypted_data_with_asset_transfers(
  uuid, jsonb, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text
) TO service_role;

-- v4 only serves a pod still running during a rolling deploy. It keeps its
-- signature, owner and service_role-only grant (CREATE OR REPLACE), refuses
-- under the locks a person holding a transfer it would leave under the old
-- key, then hands its payload to v5 with no transfer. v1 to v3 already
-- forward to v4, so they refuse too; a future v6 only has to re-create v5.
CREATE OR REPLACE FUNCTION public.rekey_user_encrypted_data_with_starting_amount(
  p_user_id uuid,
  p_starting_amount text DEFAULT NULL,
  p_asset_snapshots jsonb DEFAULT '[]'::jsonb,
  p_plan_withdrawals jsonb DEFAULT '[]'::jsonb,
  p_budget_lines jsonb DEFAULT '[]'::jsonb,
  p_transactions jsonb DEFAULT '[]'::jsonb,
  p_template_lines jsonb DEFAULT '[]'::jsonb,
  p_savings_goals jsonb DEFAULT '[]'::jsonb,
  p_monthly_budgets jsonb DEFAULT '[]'::jsonb,
  p_key_check text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  LOCK TABLE public.savings_goal_plan_withdrawal
    IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.asset_snapshot IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.user_reconciliation IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.asset_transfer IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (
    SELECT 1
    FROM public.asset_transfer t
    WHERE t.user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'rekey: asset transfers require v5'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.rekey_user_encrypted_data_with_asset_transfers(
    p_user_id,
    '[]'::jsonb,
    p_starting_amount,
    p_asset_snapshots,
    p_plan_withdrawals,
    p_budget_lines,
    p_transactions,
    p_template_lines,
    p_savings_goals,
    p_monthly_budgets,
    p_key_check
  );
END;
$$;
