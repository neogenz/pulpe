-- `create_budgets_from_template` with `p_skip_existing`: consecutive months, the
-- ones that exist skipped in order, goal exclusions per month, nothing kept when
-- one month fails, another person's template refused even when every month is
-- skipped. The refusals without it are in
-- `create-budgets-from-template.integration.spec.ts`, and so are two calls at once.
BEGIN;

-- Consecutive months of 2026, as the backend sends them.
CREATE FUNCTION public.test_months(p_first integer, p_last integer)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_agg(jsonb_build_object(
    'month', month, 'year', 2026, 'description', 'Budget ' || month || '/2026'
  ) ORDER BY month)
  FROM generate_series(p_first, p_last) AS month;
$$;

CREATE FUNCTION public.fail_late_budget_generation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.month = 7 AND NEW.year = 2026 THEN
    RAISE unique_violation USING CONSTRAINT = 'unique_month_year_per_user';
  END IF;
  IF NEW.month = 6 AND NEW.year = 2026 THEN
    RAISE unique_violation USING CONSTRAINT = 'unexpected_budget_uniqueness';
  END IF;
  IF NEW.month = 5 AND NEW.year = 2026 THEN
    RAISE EXCEPTION 'late generation failure';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER fail_late_budget_generation
BEFORE INSERT ON public.monthly_budget
FOR EACH ROW EXECUTE FUNCTION public.fail_late_budget_generation();

DO $$
DECLARE
  v_owner_id uuid := gen_random_uuid();
  v_other_id uuid := gen_random_uuid();
  v_template_id uuid := gen_random_uuid();
  v_other_template_id uuid := gen_random_uuid();
  v_goal_id uuid := gen_random_uuid();
  v_result jsonb;
  v_created_ids uuid[];
  v_caught boolean;
BEGIN
  INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
  VALUES
    (v_owner_id, 'generate-owner@local.test', 'fake',
     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
    (v_other_id, 'generate-other@local.test', 'fake',
     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

  INSERT INTO public.template (id, user_id, name, description, is_default)
  VALUES
    (v_template_id, v_owner_id, 'Owner Template', '', false),
    (v_other_template_id, v_other_id, 'Other Template', '', false);

  INSERT INTO public.savings_goal (
    id, user_id, name, target_amount, start_date, target_date, status
  ) VALUES (
    v_goal_id, v_owner_id, 'Goal', 'ciphertext', '2026-01-01', '2026-12-31', 'ACTIVE'
  );

  INSERT INTO public.template_line (
    template_id, name, amount, kind, recurrence, savings_goal_id
  ) VALUES
    (v_template_id, 'Salary', 'ciphertext', 'income', 'fixed', NULL),
    (v_template_id, 'Goal', 'ciphertext', 'saving', 'fixed', v_goal_id),
    (v_other_template_id, 'Salary', 'ciphertext', 'income', 'fixed', NULL);

  INSERT INTO public.monthly_budget (
    user_id, template_id, month, year, description
  ) VALUES (v_owner_id, v_template_id, 2, 2026, 'Existing');

  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner_id::text)::text,
    true
  );

  v_result := public.create_budgets_from_template(
    p_user_id := v_owner_id,
    p_template_id := v_template_id,
    p_periods := public.test_months(1, 3),
    p_excluded_savings_goal_ids_by_period := jsonb_build_object(
      '3/2026', jsonb_build_array(v_goal_id)
    ),
    p_skip_existing := true
  );

  SELECT array_agg((budget ->> 'id')::uuid)
  INTO v_created_ids
  FROM jsonb_array_elements(v_result -> 'budgets') AS budget;

  IF cardinality(v_created_ids) <> 2
    OR (v_result -> 'skipped_months') <> '[{"month": 2, "year": 2026}]'::jsonb
  THEN
    RAISE EXCEPTION 'FAIL: unexpected generation result %', v_result;
  END IF;

  IF (
    SELECT array_agg(month ORDER BY array_position(v_created_ids, id))
    FROM public.monthly_budget
    WHERE id = ANY(v_created_ids)
  ) IS DISTINCT FROM ARRAY[1, 3]
  THEN
    RAISE EXCEPTION 'FAIL: created ids are not chronological';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.budget_line bl
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    WHERE mb.user_id = v_owner_id
      AND mb.month = 1
      AND bl.savings_goal_id = v_goal_id
  ) OR EXISTS (
    SELECT 1
    FROM public.budget_line bl
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    WHERE mb.user_id = v_owner_id
      AND mb.month = 3
      AND bl.savings_goal_id = v_goal_id
  ) THEN
    RAISE EXCEPTION 'FAIL: per-period savings goal exclusions were not forwarded';
  END IF;

  v_caught := false;
  BEGIN
    PERFORM public.create_budgets_from_template(
      v_other_id, v_other_template_id, public.test_months(1, 1), '{}'::jsonb, true
    );
  EXCEPTION WHEN OTHERS THEN
    v_caught := true;
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: cross-user generation was accepted';
  END IF;

  -- February exists, so no month is created: the template is checked all the same.
  v_caught := false;
  BEGIN
    PERFORM public.create_budgets_from_template(
      v_owner_id, v_other_template_id, public.test_months(2, 2), '{}'::jsonb, true
    );
  EXCEPTION WHEN raise_exception THEN
    v_caught := SQLERRM = 'Template not found or access denied';
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: another user''s template was accepted when every month is skipped';
  END IF;

  v_caught := false;
  BEGIN
    PERFORM public.create_budgets_from_template(
      v_owner_id, v_template_id, public.test_months(4, 5), '{}'::jsonb, true
    );
  EXCEPTION WHEN OTHERS THEN
    v_caught := true;
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: late error was not raised';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.monthly_budget
    WHERE user_id = v_owner_id AND year = 2026 AND month IN (4, 5)
  ) THEN
    RAISE EXCEPTION 'FAIL: a partial generation survived rollback';
  END IF;

  v_result := public.create_budgets_from_template(
    v_owner_id, v_template_id, public.test_months(7, 8), '{}'::jsonb, true
  );
  IF jsonb_array_length(v_result -> 'budgets') <> 1
    OR (v_result -> 'skipped_months') <> '[{"month": 7, "year": 2026}]'::jsonb
    OR NOT EXISTS (
      SELECT 1 FROM public.monthly_budget
      WHERE user_id = v_owner_id AND year = 2026 AND month = 8
    )
  THEN
    RAISE EXCEPTION 'FAIL: period conflict did not skip and continue %', v_result;
  END IF;

  v_caught := false;
  BEGIN
    PERFORM public.create_budgets_from_template(
      v_owner_id, v_template_id, public.test_months(6, 6), '{}'::jsonb, true
    );
  EXCEPTION WHEN unique_violation THEN
    v_caught := true;
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: an unrelated uniqueness error was skipped';
  END IF;

  -- The answer v0.67.0 accepts holds nothing but the budgets.
  v_result := public.create_budgets_from_template(
    p_user_id := v_owner_id,
    p_template_id := v_template_id,
    p_periods := public.test_months(9, 9),
    p_excluded_savings_goal_ids_by_period := '{}'::jsonb
  );
  IF ARRAY(SELECT jsonb_object_keys(v_result)) <> ARRAY['budgets'] THEN
    RAISE EXCEPTION 'FAIL: a creation without p_skip_existing answered %', v_result;
  END IF;

  RAISE NOTICE 'GENERATE BUDGETS ATOMICALLY: ALL ASSERTIONS PASSED';
END;
$$;

ROLLBACK;
