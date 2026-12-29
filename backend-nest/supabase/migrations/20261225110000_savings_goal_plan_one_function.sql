-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Applying a savings plan was four nested functions, the inner three reached
-- only through the outer one. It is one body now, under the name, arguments and
-- answer v0.67.0 already calls.
--
-- The goal row is the only lock. The functions the API calls to move money on a
-- goal take it first, and an ordinary write on a linked line or movement queues
-- on it through the revision triggers, so the advisory locks in front of it added
-- nothing. `apply_savings_goal_generation_stop`, which only v0.67.0 calls, still
-- takes the old advisory lock alone: its line updates queue on the goal row
-- through those same triggers.

CREATE OR REPLACE FUNCTION public.lock_savings_goal_for_withdrawal(
  p_goal_id uuid,
  p_expected_revision bigint
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_name text;
  v_revision bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  SELECT sg.name, sg.balance_revision
  INTO v_name, v_revision
  FROM public.savings_goal sg
  WHERE sg.id = p_goal_id AND sg.user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  IF v_revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Savings goal balance changed' USING ERRCODE = 'P0001';
  END IF;

  RETURN v_name;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_savings_goal_plan_with_destinations(
  p_goal_id uuid,
  p_min_period_index int,
  p_line_updates jsonb,
  p_plan_withdrawals jsonb,
  p_expected_revision bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_goal_name text;
  v_replaced_periods int[];
  v_updated_lines jsonb;
  v_incomes jsonb;
  v_removed_budget_ids uuid[];
  v_refusal text;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals) AS p(month int, year int, amount text)
    WHERE p.month IS NULL
      OR p.year IS NULL
      OR p.month NOT BETWEEN 1 AND 12
      OR p.year NOT BETWEEN 1 AND 9999
      OR (p.year * 12 + p.month) < p_min_period_index
      OR btrim(p.amount) = ''
  ) THEN
    RAISE EXCEPTION 'Plan line in past period' USING ERRCODE = 'P0001';
  END IF;

  v_goal_name := public.lock_savings_goal_for_withdrawal(
    p_goal_id, p_expected_revision
  );

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals) AS p(destination text)
    WHERE p.destination NOT IN ('goal_only', 'linked_income')
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal destination invalid' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals) AS p(month int, year int)
    GROUP BY p.month, p.year
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal period duplicated' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month int, year int, amount text, destination text)
    WHERE p.amount IS NOT NULL
      AND p.destination = 'linked_income'
      AND NOT EXISTS (
        SELECT 1 FROM public.monthly_budget mb
        WHERE mb.user_id = v_uid AND mb.month = p.month AND mb.year = p.year
      )
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal budget missing' USING ERRCODE = 'P0001';
  END IF;

  -- A new withdrawal and an edited saving both replace the withdrawal the plan
  -- had for that month. A withdrawal the user noted by hand is left alone.
  SELECT array_agg(replaced.period) INTO v_replaced_periods
  FROM (
    SELECT p.year * 12 + p.month AS period
    FROM jsonb_to_recordset(p_plan_withdrawals) AS p(month int, year int)
    UNION
    SELECT mb.year * 12 + mb.month
    FROM jsonb_to_recordset(p_line_updates) AS u(budget_line_id uuid)
    JOIN public.budget_line bl ON bl.id = u.budget_line_id
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    WHERE mb.user_id = v_uid
  ) replaced;

  IF EXISTS (
    SELECT 1
    FROM public.budget_line bl
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    WHERE bl.source_savings_goal_id = p_goal_id
      AND bl.is_savings_goal_plan_adjustment
      AND mb.year * 12 + mb.month = ANY(v_replaced_periods)
      AND (bl.checked_at IS NOT NULL OR EXISTS (
        SELECT 1 FROM public.transaction tx WHERE tx.budget_line_id = bl.id
      ))
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal already realized' USING ERRCODE = 'P0001';
  END IF;

  WITH updated AS (
    UPDATE public.budget_line bl
    SET amount = u.amount,
        original_amount = NULL,
        original_currency = NULL,
        exchange_rate = NULL,
        is_manually_adjusted = true
    FROM jsonb_to_recordset(p_line_updates) AS u(budget_line_id uuid, amount text),
      public.monthly_budget mb
    WHERE bl.id = u.budget_line_id
      AND mb.id = bl.budget_id
      AND mb.user_id = v_uid
      AND bl.savings_goal_id = p_goal_id
      AND bl.kind = 'saving'::public.transaction_kind
      AND bl.checked_at IS NULL
      AND (mb.year * 12 + mb.month) >= p_min_period_index
    RETURNING bl.*
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(updated) ORDER BY updated.id), '[]'::jsonb)
  INTO v_updated_lines
  FROM updated;

  IF jsonb_array_length(v_updated_lines) <> jsonb_array_length(p_line_updates) THEN
    SELECT CASE
      WHEN bool_or(linked.id IS NULL) THEN 'Plan line not linked'
      WHEN bool_or(linked.checked_at IS NOT NULL) THEN 'Plan line already checked'
      WHEN bool_or(linked.period < p_min_period_index) THEN 'Plan line in past period'
      ELSE 'Plan line not linked'
    END
    INTO v_refusal
    FROM jsonb_to_recordset(p_line_updates) AS u(budget_line_id uuid)
    LEFT JOIN (
      SELECT bl.id, bl.checked_at, mb.year * 12 + mb.month AS period
      FROM public.budget_line bl
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id
      WHERE mb.user_id = v_uid
        AND bl.savings_goal_id = p_goal_id
        AND bl.kind = 'saving'::public.transaction_kind
    ) linked ON linked.id = u.budget_line_id;
    RAISE EXCEPTION '%', v_refusal USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.savings_goal_plan_withdrawal w
  WHERE w.savings_goal_id = p_goal_id
    AND w.user_id = v_uid
    AND w.year * 12 + w.month = ANY(v_replaced_periods);

  WITH removed AS (
    DELETE FROM public.budget_line bl
    USING public.monthly_budget mb
    WHERE mb.id = bl.budget_id
      AND mb.user_id = v_uid
      AND bl.source_savings_goal_id = p_goal_id
      AND bl.is_savings_goal_plan_adjustment
      AND mb.year * 12 + mb.month = ANY(v_replaced_periods)
    RETURNING bl.budget_id
  )
  SELECT array_agg(removed.budget_id) INTO v_removed_budget_ids FROM removed;

  INSERT INTO public.savings_goal_plan_withdrawal (
    savings_goal_id, user_id, month, year, amount
  )
  SELECT p_goal_id, v_uid, p.month, p.year, p.amount
  FROM jsonb_to_recordset(p_plan_withdrawals)
    AS p(month int, year int, amount text, destination text)
  WHERE p.amount IS NOT NULL
    AND COALESCE(p.destination, 'goal_only') = 'goal_only';

  WITH income AS (
    INSERT INTO public.budget_line (
      budget_id, name, amount, kind, recurrence, source_savings_goal_id,
      source_savings_goal_name, is_manually_adjusted,
      is_savings_goal_plan_adjustment
    )
    SELECT mb.id, 'Retrait — ' || v_goal_name, p.amount,
           'income'::public.transaction_kind,
           'one_off'::public.transaction_recurrence,
           p_goal_id, v_goal_name, true, true
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month int, year int, amount text, destination text)
    JOIN public.monthly_budget mb
      ON mb.user_id = v_uid AND mb.month = p.month AND mb.year = p.year
    WHERE p.amount IS NOT NULL
      AND p.destination = 'linked_income'
    RETURNING *
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(income)), '[]'::jsonb) INTO v_incomes
  FROM income;

  v_updated_lines := v_updated_lines || v_incomes;
  RETURN jsonb_build_object(
    'updated_lines', v_updated_lines,
    'touched_budget_ids', to_jsonb(ARRAY(
      SELECT (line ->> 'budget_id')::uuid
      FROM jsonb_array_elements(v_updated_lines) AS line
      UNION
      SELECT unnest(v_removed_budget_ids)
    ))
  );
END;
$$;

DROP FUNCTION public.apply_savings_goal_plan(uuid, int, jsonb, jsonb);
DROP FUNCTION public.apply_savings_goal_plan_core(uuid, int, jsonb, jsonb);
DROP FUNCTION public.apply_savings_goal_plan_with_destinations_core(
  uuid, int, jsonb, jsonb
);
