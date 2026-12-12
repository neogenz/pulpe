-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Retours Mon patrimoine (PUL-396): a free movement (`transaction` with
-- `budget_line_id IS NULL`) can carry a counterpart account (`asset_id`,
-- « Versée sur » / « Dette remboursée » / « Tiré de »), unifying quick `+`
-- movements and cross-side transfers (`Budget ↔ Séparé`) with prévisions.
--
-- Contract because the foreign key is inline, CHECK constraints are added on
-- `public.transaction`, and the `carry_account_to_freed_transactions` trigger
-- is recreated to widen its WHEN clause. v0.67.0 never reads or writes
-- `transaction.asset_id`, and every modified RPC keeps its exact signature and
-- return type.

-- ---------------------------------------------------------------------------
-- 1. Column, constraints, partial index
-- ---------------------------------------------------------------------------

ALTER TABLE public.transaction
  ADD COLUMN asset_id uuid REFERENCES public.asset (id) ON DELETE SET NULL,
  ADD CONSTRAINT transaction_account_not_asset CHECK (account_id <> asset_id),
  ADD CONSTRAINT transaction_allocated_no_asset
    CHECK (budget_line_id IS NULL OR asset_id IS NULL),
  ADD CONSTRAINT transaction_withdrawal_no_asset
    CHECK (source_savings_goal_id IS NULL OR asset_id IS NULL);

-- Serve the ON DELETE SET NULL scan when an asset is deleted and asset reads.
CREATE INDEX idx_transaction_asset_id
  ON public.transaction (asset_id) WHERE asset_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Guard trigger (`enforce_asset_line_link` extended to `transaction`)
-- ---------------------------------------------------------------------------

-- CREATE OR REPLACE keeps the owner, the revoked grants and existing triggers.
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

  IF TG_TABLE_NAME IN ('budget_line', 'transaction') THEN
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

CREATE TRIGGER enforce_transaction_asset_link
  BEFORE INSERT OR UPDATE OF asset_id, kind, budget_id ON public.transaction
  FOR EACH ROW EXECUTE FUNCTION public.enforce_asset_line_link();

-- ---------------------------------------------------------------------------
-- 3. Freed movements inherit both `account_id` and `asset_id` from a deleted prévision
-- ---------------------------------------------------------------------------

-- BEFORE DELETE clears `budget_line_id` in the same UPDATE so
-- `transaction_allocated_no_asset` holds while `asset_id` is carried over.
CREATE OR REPLACE FUNCTION public.carry_account_to_freed_transactions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_carry_account_id uuid := NULL;
  v_carry_asset_id uuid := NULL;
BEGIN
  IF OLD.account_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.asset a
    JOIN public.monthly_budget mb ON mb.user_id = a.user_id
    WHERE a.id = OLD.account_id
      AND mb.id = OLD.budget_id
  ) THEN
    v_carry_account_id := OLD.account_id;
  END IF;

  IF OLD.asset_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.asset a
    JOIN public.monthly_budget mb ON mb.user_id = a.user_id
    WHERE a.id = OLD.asset_id
      AND mb.id = OLD.budget_id
  ) THEN
    v_carry_asset_id := OLD.asset_id;
  END IF;

  IF v_carry_account_id IS NOT NULL OR v_carry_asset_id IS NOT NULL THEN
    UPDATE public.transaction t
    SET
      budget_line_id = NULL,
      account_id = COALESCE(v_carry_account_id, t.account_id),
      asset_id = CASE
        WHEN t.source_savings_goal_id IS NULL AND v_carry_asset_id IS NOT NULL
          THEN v_carry_asset_id
        ELSE t.asset_id
      END
    WHERE t.budget_line_id = OLD.id;
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS carry_account_to_freed_transactions ON public.budget_line;

CREATE TRIGGER carry_account_to_freed_transactions
  BEFORE DELETE ON public.budget_line
  FOR EACH ROW
  WHEN (OLD.account_id IS NOT NULL OR OLD.asset_id IS NOT NULL)
  EXECUTE FUNCTION public.carry_account_to_freed_transactions();

-- ---------------------------------------------------------------------------
-- 4. Atomic tagged transaction update persists `asset_id`
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_transaction_with_tags(
  p_transaction_id uuid,
  p_patch jsonb,
  p_tag_ids uuid[]
)
RETURNS public.transaction
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  current_row public.transaction%ROWTYPE;
  patched_row public.transaction%ROWTYPE;
BEGIN
  SELECT source.*
  INTO current_row
  FROM public.transaction AS source
  WHERE source.id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(p_patch, '{}'::jsonb) <> '{}'::jsonb THEN
    SELECT populated.*
    INTO patched_row
    FROM jsonb_populate_record(current_row, p_patch) AS populated;

    UPDATE public.transaction AS target
    SET
      account_id = patched_row.account_id,
      asset_id = patched_row.asset_id,
      name = patched_row.name,
      amount = patched_row.amount,
      original_amount = patched_row.original_amount,
      original_currency = patched_row.original_currency,
      target_currency = patched_row.target_currency,
      exchange_rate = patched_row.exchange_rate,
      kind = patched_row.kind,
      transaction_date = patched_row.transaction_date,
      checked_at = patched_row.checked_at,
      updated_at = patched_row.updated_at
    WHERE target.id = p_transaction_id
    RETURNING target.* INTO current_row;
  END IF;

  DELETE FROM public.transaction_tag AS link
  WHERE link.transaction_id = p_transaction_id;

  INSERT INTO public.transaction_tag (transaction_id, tag_id)
  SELECT p_transaction_id, tag_id
  FROM unnest(COALESCE(p_tag_ids, ARRAY[]::uuid[])) AS tag_id;

  RETURN current_row;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Asset movement reads include free movements linked by `asset_id`
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_asset_movements(p_since timestamptz)
RETURNS TABLE (
  movement text,
  id uuid,
  budget_line_id uuid,
  kind public.transaction_kind,
  amount text,
  checked_at timestamptz,
  account_id uuid,
  asset_id uuid
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $$
  WITH own_budget AS (
    SELECT mb.id
    FROM public.monthly_budget mb
    WHERE mb.user_id = (SELECT auth.uid())
  ),
  linked_line AS (
    SELECT bl.id, bl.kind, bl.amount, bl.checked_at, bl.account_id, bl.asset_id
    FROM public.budget_line bl
    JOIN own_budget ob ON ob.id = bl.budget_id
    WHERE (bl.account_id IS NOT NULL OR bl.asset_id IS NOT NULL)
      AND (
        bl.checked_at > p_since
        OR EXISTS (
          SELECT 1
          FROM public.transaction t
          WHERE t.budget_line_id = bl.id
            AND t.checked_at > p_since
        )
      )
  )
  SELECT 'line', l.id, NULL::uuid, l.kind, l.amount, l.checked_at,
         l.account_id, l.asset_id
  FROM linked_line l
  UNION ALL
  SELECT 'real', t.id, t.budget_line_id, t.kind, t.amount, t.checked_at,
         NULL::uuid, NULL::uuid
  FROM public.transaction t
  JOIN linked_line l ON l.id = t.budget_line_id
  WHERE t.checked_at IS NOT NULL
  UNION ALL
  SELECT 'free', t.id, NULL::uuid, t.kind, t.amount, t.checked_at,
         t.account_id, t.asset_id
  FROM public.transaction t
  JOIN own_budget ob ON ob.id = t.budget_id
  WHERE t.budget_line_id IS NULL
    AND (t.account_id IS NOT NULL OR t.asset_id IS NOT NULL)
    AND t.checked_at > p_since
$$;

CREATE OR REPLACE FUNCTION public.list_asset_movements_for(
  p_since timestamptz,
  p_asset_id uuid DEFAULT NULL
)
RETURNS TABLE (
  movement text,
  id uuid,
  budget_line_id uuid,
  kind public.transaction_kind,
  amount text,
  checked_at timestamptz,
  account_id uuid,
  asset_id uuid,
  name text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $$
  WITH own_budget AS (
    SELECT mb.id
    FROM public.monthly_budget mb
    WHERE mb.user_id = (SELECT auth.uid())
  ),
  linked_line AS (
    SELECT bl.id, bl.kind, bl.amount, bl.checked_at, bl.account_id,
           bl.asset_id, bl.name
    FROM public.budget_line bl
    JOIN own_budget ob ON ob.id = bl.budget_id
    WHERE (bl.account_id IS NOT NULL OR bl.asset_id IS NOT NULL)
      AND (
        p_asset_id IS NULL
        OR bl.account_id = p_asset_id
        OR bl.asset_id = p_asset_id
      )
      AND (
        bl.checked_at > p_since
        OR EXISTS (
          SELECT 1
          FROM public.transaction t
          WHERE t.budget_line_id = bl.id
            AND t.checked_at > p_since
        )
      )
  )
  SELECT 'line', l.id, NULL::uuid, l.kind, l.amount, l.checked_at,
         l.account_id, l.asset_id, l.name
  FROM linked_line l
  UNION ALL
  SELECT 'real', t.id, t.budget_line_id, t.kind, t.amount, t.checked_at,
         NULL::uuid, NULL::uuid, t.name
  FROM public.transaction t
  JOIN linked_line l ON l.id = t.budget_line_id
  WHERE t.checked_at IS NOT NULL
  UNION ALL
  SELECT 'free', t.id, NULL::uuid, t.kind, t.amount, t.checked_at,
         t.account_id, t.asset_id, t.name
  FROM public.transaction t
  JOIN own_budget ob ON ob.id = t.budget_id
  WHERE t.budget_line_id IS NULL
    AND (t.account_id IS NOT NULL OR t.asset_id IS NOT NULL)
    AND (
      p_asset_id IS NULL
      OR t.account_id = p_asset_id
      OR t.asset_id = p_asset_id
    )
    AND t.checked_at > p_since
$$;
