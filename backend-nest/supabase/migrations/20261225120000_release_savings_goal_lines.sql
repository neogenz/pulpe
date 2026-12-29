-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- A goal that stops or ends sooner releases its future lines: they are kept
-- without the goal ("freeze") or deleted ("remove"). Stopping a goal and bringing
-- its date forward were two functions doing the same writes.
--
-- v0.67.0 still calls apply_savings_goal_generation_stop,
-- reconcile_savings_goal_target_date and get_savings_goal_deletion_impact: they
-- stay while it can still be put back.

-- Without p_goal_patch, the listed lines must all be releasable. With it, the
-- date moves forward: the list must be every releasable line from that month on,
-- so a line linked since the user looked is refused, not forgotten.
CREATE FUNCTION public.release_savings_goal_lines(
  p_goal_id uuid,
  p_mode text,
  p_budget_line_ids uuid[],
  p_min_period_index int,
  p_expected_target_date date DEFAULT NULL,
  p_goal_patch jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_goal public.savings_goal%ROWTYPE;
  v_patched public.savings_goal%ROWTYPE;
  v_line_ids uuid[];
  v_budget_ids uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;
  IF (p_mode IN ('freeze', 'remove')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Savings goal release mode invalid' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_goal
  FROM public.savings_goal sg
  WHERE sg.id = p_goal_id AND sg.user_id = v_uid
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  IF p_goal_patch IS NOT NULL THEN
    v_patched := jsonb_populate_record(v_goal, p_goal_patch);
    IF p_goal_patch - ARRAY[
        'name', 'start_date', 'target_amount', 'target_date', 'status',
        'original_target_amount', 'original_currency', 'target_currency',
        'exchange_rate', 'initial_amount'
      ] <> '{}'::jsonb
      OR v_patched.target_date IS NULL
      OR v_patched.start_date > v_patched.target_date
    THEN
      RAISE EXCEPTION 'Savings goal release patch invalid' USING ERRCODE = 'P0001';
    END IF;
    IF v_goal.target_date IS NULL
      OR v_goal.target_date IS DISTINCT FROM p_expected_target_date
      OR v_patched.target_date >= v_goal.target_date
    THEN
      RAISE EXCEPTION 'Savings goal release conflict' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- No line can join the goal while its row is locked.
  SELECT COALESCE(array_agg(line.id ORDER BY line.id), '{}'),
         COALESCE(array_agg(DISTINCT line.budget_id), '{}')
  INTO v_line_ids, v_budget_ids
  FROM (
    SELECT bl.id, bl.budget_id
    FROM public.budget_line bl
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    WHERE mb.user_id = v_uid
      AND bl.savings_goal_id = p_goal_id
      AND bl.kind = 'saving'::public.transaction_kind
      AND bl.checked_at IS NULL
      AND NOT bl.is_manually_adjusted
      AND mb.year * 12 + mb.month >= p_min_period_index
      AND (p_goal_patch IS NOT NULL OR bl.id = ANY(p_budget_line_ids))
    ORDER BY bl.id
    FOR UPDATE OF bl
  ) line;

  IF v_line_ids <> ARRAY(SELECT unnest(p_budget_line_ids) AS id ORDER BY id) THEN
    IF EXISTS (
      SELECT unnest(p_budget_line_ids)
      EXCEPT
      SELECT bl.id
      FROM public.budget_line bl
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id
      WHERE mb.user_id = v_uid
        AND bl.savings_goal_id = p_goal_id
        AND bl.kind = 'saving'::public.transaction_kind
    ) THEN
      RAISE EXCEPTION 'Savings goal line not linked' USING ERRCODE = 'P0001';
    END IF;
    RAISE EXCEPTION 'Savings goal release conflict' USING ERRCODE = 'P0001';
  END IF;

  IF p_mode = 'freeze' THEN
    -- Adjusted by hand: the next change of the Mois Type leaves the line alone.
    UPDATE public.budget_line
    SET savings_goal_id = NULL, is_manually_adjusted = true
    WHERE id = ANY(v_line_ids);
  ELSE
    DELETE FROM public.budget_line WHERE id = ANY(v_line_ids);
  END IF;

  IF p_goal_patch IS NOT NULL THEN
    UPDATE public.savings_goal
    SET name = v_patched.name,
        start_date = v_patched.start_date,
        target_amount = v_patched.target_amount,
        target_date = v_patched.target_date,
        status = v_patched.status,
        original_target_amount = v_patched.original_target_amount,
        original_currency = v_patched.original_currency,
        target_currency = v_patched.target_currency,
        exchange_rate = v_patched.exchange_rate,
        initial_amount = v_patched.initial_amount
    WHERE id = p_goal_id
    RETURNING * INTO v_goal;
  END IF;

  RETURN jsonb_build_object(
    'goal', to_jsonb(v_goal),
    'affected_line_ids', v_line_ids,
    'touched_budget_ids', v_budget_ids
  );
END;
$$;

REVOKE ALL ON FUNCTION public.release_savings_goal_lines(
  uuid, text, uuid[], int, date, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_savings_goal_lines(
  uuid, text, uuid[], int, date, jsonb
) TO authenticated, service_role;

-- Same arguments, same refusals, same answer. The revision is what the preview
-- showed: the id and last change of each line and movement the deletion touches.
CREATE OR REPLACE FUNCTION public.apply_savings_goal_deletion(
  p_goal_id uuid,
  p_mode text,
  p_revision jsonb
) RETURNS TABLE (budget_id uuid)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_template_lines jsonb;
  v_budget_lines jsonb;
  v_transactions jsonb;
  v_line_ids uuid[];
  v_budget_ids uuid[];
  v_shown jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;
  IF (p_mode IN (
    'goal_only', 'goal_and_forecasts', 'goal_forecasts_and_transactions'
  )) IS NOT TRUE THEN
    RAISE EXCEPTION 'Savings goal deletion mode invalid' USING ERRCODE = 'P0001';
  END IF;

  PERFORM 1
  FROM public.savings_goal sg
  WHERE sg.id = p_goal_id AND sg.user_id = v_uid
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  -- One statement per table, parents first: each one sees what was committed
  -- before the lock it waited for.
  SELECT COALESCE(jsonb_agg(line.entry ORDER BY line.entry), '[]'::jsonb)
  INTO v_template_lines
  FROM (
    SELECT jsonb_build_object('id', tl.id, 'updatedAt', tl.updated_at) AS entry
    FROM public.template_line tl
    WHERE tl.savings_goal_id = p_goal_id
    ORDER BY tl.id
    FOR UPDATE
  ) line;

  SELECT COALESCE(jsonb_agg(line.entry ORDER BY line.entry), '[]'::jsonb),
         array_agg(line.id),
         array_agg(DISTINCT line.budget_id)
  INTO v_budget_lines, v_line_ids, v_budget_ids
  FROM (
    SELECT bl.id, bl.budget_id,
           jsonb_build_object('id', bl.id, 'updatedAt', bl.updated_at) AS entry
    FROM public.budget_line bl
    WHERE bl.savings_goal_id = p_goal_id
    ORDER BY bl.id
    FOR UPDATE
  ) line;

  SELECT COALESCE(jsonb_agg(movement.entry ORDER BY movement.entry), '[]'::jsonb)
  INTO v_transactions
  FROM (
    SELECT jsonb_build_object('id', tx.id, 'updatedAt', tx.updated_at) AS entry
    FROM public.transaction tx
    WHERE tx.budget_line_id = ANY(v_line_ids)
    ORDER BY tx.id
    FOR UPDATE
  ) movement;

  -- The app may send the entries back in another order.
  SELECT jsonb_object_agg(part.key, (
    SELECT COALESCE(jsonb_agg(entry ORDER BY entry), '[]'::jsonb)
    FROM jsonb_array_elements(part.value) AS entry
  ))
  INTO v_shown
  FROM jsonb_each(p_revision) AS part;

  IF v_shown IS DISTINCT FROM jsonb_build_object(
    'templateLines', v_template_lines,
    'budgetLines', v_budget_lines,
    'transactions', v_transactions
  ) THEN
    RAISE EXCEPTION 'Savings goal deletion impact changed' USING ERRCODE = 'P0001';
  END IF;

  IF p_mode = 'goal_forecasts_and_transactions' THEN
    DELETE FROM public.transaction tx WHERE tx.budget_line_id = ANY(v_line_ids);
  END IF;
  IF p_mode <> 'goal_only' THEN
    DELETE FROM public.budget_line bl WHERE bl.id = ANY(v_line_ids);
    DELETE FROM public.template_line tl WHERE tl.savings_goal_id = p_goal_id;
    RETURN QUERY SELECT unnest(v_budget_ids);
  END IF;

  DELETE FROM public.savings_goal sg WHERE sg.id = p_goal_id;
END;
$$;
