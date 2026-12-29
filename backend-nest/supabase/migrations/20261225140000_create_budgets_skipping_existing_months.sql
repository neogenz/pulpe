-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Creating several months from a Mois Type was two functions that differed on one
-- decision: a month that already has a budget is a refusal or is skipped. The
-- caller says which. v0.67.0 calls this one without p_skip_existing and the other
-- by its name, so generate_budgets_from_template stays while it can still be put
-- back.

DROP FUNCTION public.create_budgets_from_template(uuid, uuid, jsonb, jsonb);

CREATE FUNCTION public.create_budgets_from_template(
  p_user_id uuid,
  p_template_id uuid,
  p_periods jsonb,
  p_excluded_savings_goal_ids_by_period jsonb DEFAULT '{}'::jsonb,
  p_skip_existing boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_period record;
  v_budgets jsonb := '[]'::jsonb;
  v_skipped_months jsonb := '[]'::jsonb;
  v_constraint_name text;
BEGIN
  IF p_user_id IS NULL
    OR (
      auth.uid() IS DISTINCT FROM p_user_id
      AND current_user <> 'service_role'
    )
  THEN
    RAISE EXCEPTION 'User access denied';
  END IF;

  IF jsonb_typeof(p_periods) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_periods) NOT BETWEEN 1 AND 36
  THEN
    RAISE EXCEPTION 'Invalid budget periods';
  END IF;

  IF jsonb_typeof(COALESCE(p_excluded_savings_goal_ids_by_period, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'Invalid savings goal exclusions';
  END IF;

  -- Before the loop: when every month is skipped, nothing else checks it.
  IF NOT EXISTS (
    SELECT 1 FROM public.template
    WHERE id = p_template_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Template not found or access denied';
  END IF;

  -- Two creations for one user wait for each other instead of deadlocking on the
  -- savings goals their lines are linked to. Same key as
  -- generate_budgets_from_template.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('generate_budgets:' || p_user_id::text, 0)
  );

  FOR v_period IN
    SELECT
      (period ->> 'month')::integer AS month,
      (period ->> 'year')::integer AS year,
      period ->> 'description' AS description
    FROM jsonb_array_elements(p_periods) WITH ORDINALITY AS t(period, position)
    ORDER BY position
  LOOP
    IF p_skip_existing AND EXISTS (
      SELECT 1 FROM public.monthly_budget
      WHERE user_id = p_user_id
        AND month = v_period.month
        AND year = v_period.year
    ) THEN
      v_skipped_months := v_skipped_months
        || jsonb_build_object('month', v_period.month, 'year', v_period.year);
      CONTINUE;
    END IF;

    BEGIN
      v_budgets := v_budgets || (public.create_budget_from_template(
        p_user_id := p_user_id,
        p_template_id := p_template_id,
        p_month := v_period.month,
        p_year := v_period.year,
        p_description := v_period.description,
        p_excluded_savings_goal_ids := ARRAY(
          SELECT jsonb_array_elements_text(
            p_excluded_savings_goal_ids_by_period
              -> (v_period.month || '/' || v_period.year)
          )::uuid
        )
      ) -> 'budget');
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint_name = CONSTRAINT_NAME;
      IF NOT p_skip_existing
        OR v_constraint_name IS DISTINCT FROM 'unique_month_year_per_user'
      THEN
        RAISE;
      END IF;
      v_skipped_months := v_skipped_months
        || jsonb_build_object('month', v_period.month, 'year', v_period.year);
    END;
  END LOOP;

  -- v0.67.0 refuses an answer that carries a key it does not know.
  RETURN jsonb_build_object('budgets', v_budgets) || CASE
    WHEN p_skip_existing
    THEN jsonb_build_object('skipped_months', v_skipped_months)
    ELSE '{}'::jsonb
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.create_budgets_from_template(
  uuid, uuid, jsonb, jsonb, boolean
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_budgets_from_template(
  uuid, uuid, jsonb, jsonb, boolean
) TO authenticated, service_role;
