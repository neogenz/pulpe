-- Real PostgreSQL sessions queue on one goal, whose row is the only lock.
--   1. A withdrawal realization, then a plan destination change, both from the
--      same certified balance revision: the plan must fail its revision CAS
--      before deleting or replacing the realized forecast.
--   2. An earlier target date, then a plan, from the same revision: the date moves
--      and the plan is refused, neither waiting for the other forever.

CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA extensions;

CREATE TEMP TABLE savings_goal_plan_concurrency_fixture (
  user_id uuid NOT NULL,
  goal_id uuid NOT NULL,
  template_id uuid NOT NULL,
  budget_id uuid NOT NULL,
  line_id uuid NOT NULL,
  saving_line_id uuid NOT NULL,
  transaction_id uuid NOT NULL
) ON COMMIT PRESERVE ROWS;

CREATE TEMP TABLE savings_goal_plan_concurrency_error (
  message text NOT NULL
) ON COMMIT PRESERVE ROWS;

INSERT INTO savings_goal_plan_concurrency_fixture
VALUES (
  gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
  gen_random_uuid(), gen_random_uuid(), gen_random_uuid()
);

-- Returns once the session waits for a lock another one holds.
CREATE FUNCTION pg_temp.wait_until_queued(p_session text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  FOR attempt IN 1..500 LOOP
    IF EXISTS (
      SELECT 1 FROM pg_stat_activity
      WHERE application_name = p_session AND wait_event_type = 'Lock'
    ) THEN
      RETURN;
    END IF;
    PERFORM pg_sleep(0.01);
  END LOOP;
  RAISE EXCEPTION 'FAIL: % did not queue on the goal', p_session;
END;
$$;

INSERT INTO auth.users (
  id, email, encrypted_password, instance_id, aud, role,
  confirmation_token, recovery_token, email_change_token_new
)
SELECT
  user_id, 'sg-plan-concurrency-' || user_id || '@local.test', 'fake',
  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  '', '', ''
FROM savings_goal_plan_concurrency_fixture;
INSERT INTO public.savings_goal (
  id, user_id, name, target_amount, initial_amount, target_date, status
)
SELECT goal_id, user_id, 'Maison', 'enc-target', 'enc-stock', '2031-06-01', 'ACTIVE'
FROM savings_goal_plan_concurrency_fixture;
INSERT INTO public.template (id, user_id, name, description, is_default)
SELECT template_id, user_id, 'Plan test', '', false
FROM savings_goal_plan_concurrency_fixture;
INSERT INTO public.monthly_budget (
  id, user_id, template_id, month, year, description
)
SELECT budget_id, user_id, template_id, 6, 2030, ''
FROM savings_goal_plan_concurrency_fixture;
INSERT INTO public.budget_line (
  id, budget_id, name, amount, kind, recurrence,
  source_savings_goal_id, is_manually_adjusted,
  is_savings_goal_plan_adjustment
)
SELECT
  line_id, budget_id, 'Retrait — Maison', 'enc-forecast',
  'income', 'one_off', goal_id, true, true
FROM savings_goal_plan_concurrency_fixture;
INSERT INTO public.budget_line (
  id, budget_id, name, amount, kind, recurrence, savings_goal_id
)
SELECT saving_line_id, budget_id, 'Épargne', 'enc-saving', 'saving', 'fixed', goal_id
FROM savings_goal_plan_concurrency_fixture;

DO $$
DECLARE
  -- dblink runs inside the database container and dials the server back on the
  -- address that server answers on. Two constraints meet here: host.docker.
  -- internal exists under Docker Desktop but not under the Docker Engine on CI
  -- runners, and dblink refuses a loopback hop because `postgres` is not a
  -- superuser here and local pg_hba is `trust`, so the password it was given
  -- would go unused. inet_server_addr() satisfies both: it is resolved at run
  -- time, and it routes over the bridge, where the password is required.
  v_connection text;
  v_user_id uuid;
  v_goal_id uuid;
  v_budget_id uuid;
  v_line_id uuid;
  v_saving_line_id uuid;
  v_transaction_id uuid;
  v_revision bigint;
  v_result text;
  v_error text;
  v_connection_name text;
  v_count integer;
BEGIN
  SELECT user_id, goal_id, budget_id, line_id, saving_line_id, transaction_id
  INTO v_user_id, v_goal_id, v_budget_id, v_line_id, v_saving_line_id, v_transaction_id
  FROM savings_goal_plan_concurrency_fixture;

  v_connection := format(
    'hostaddr=%s port=%s dbname=%s user=%s password=postgres',
    inet_server_addr(), inet_server_port(), current_database(), current_user
  );

  SELECT balance_revision INTO v_revision
  FROM public.savings_goal WHERE id = v_goal_id;

  FOREACH v_connection_name IN ARRAY ARRAY[
    'sg_plan_holder', 'sg_plan_realize', 'sg_plan_apply', 'sg_plan_date'
  ] LOOP
    PERFORM extensions.dblink_connect(
      v_connection_name,
      v_connection || ' application_name=' || v_connection_name
    );
  END LOOP;

  -- A third session holds the goal, so that both calls queue in a known order.
  PERFORM extensions.dblink_exec('sg_plan_holder', format(
    'BEGIN; UPDATE public.savings_goal SET name = name WHERE id = %L', v_goal_id
  ));

  IF COALESCE(
    NULLIF(current_setting('test.savings_goal_plan_force_failure', true), '')::boolean,
    false
  ) THEN
    RAISE EXCEPTION 'FORCED: savings goal plan concurrency cleanup proof';
  END IF;

  PERFORM extensions.dblink_send_query('sg_plan_realize', format($realize$
    WITH claims AS (
      SELECT set_config(
        'request.jwt.claims',
        %L,
        false
      )
    )
    SELECT (public.create_savings_goal_withdrawal(
      %L::uuid,
      %s,
      jsonb_build_object(
        'id', %L::uuid,
        'budget_id', %L::uuid,
        'budget_line_id', %L::uuid,
        'name', 'Reprise',
        'amount', 'enc-real',
        'kind', 'income',
        'transaction_date', '2030-06-10T00:00:00Z',
        'checked_at', '2030-06-10T00:00:00Z'
      ),
      NULL
    )).id::text
    FROM claims;
  $realize$,
    json_build_object('sub', v_user_id::text)::text,
    v_goal_id, v_revision, v_transaction_id, v_budget_id, v_line_id
  ));

  PERFORM pg_temp.wait_until_queued('sg_plan_realize');

  PERFORM extensions.dblink_send_query('sg_plan_apply', format($plan$
    WITH claims AS (
      SELECT set_config(
        'request.jwt.claims',
        %L,
        false
      )
    )
    SELECT public.apply_savings_goal_plan_with_destinations(
      %L::uuid,
      %s,
      '[]'::jsonb,
      jsonb_build_array(jsonb_build_object(
        'month', 6,
        'year', 2030,
        'amount', 'enc-plan',
        'destination', 'goal_only'
      )),
      %s
    )::text
    FROM claims;
  $plan$,
    json_build_object('sub', v_user_id::text)::text,
    v_goal_id, 2030 * 12 + 6, v_revision
  ));

  PERFORM pg_temp.wait_until_queued('sg_plan_apply');

  PERFORM extensions.dblink_exec('sg_plan_holder', 'COMMIT');

  SELECT id INTO v_result
  FROM extensions.dblink_get_result('sg_plan_realize') AS realized(id text);
  IF v_result IS DISTINCT FROM v_transaction_id::text THEN
    RAISE EXCEPTION 'FAIL: queued realization did not commit';
  END IF;

  SELECT result INTO v_result
  FROM extensions.dblink_get_result('sg_plan_apply', false) AS applied(result text);
  v_error := extensions.dblink_error_message('sg_plan_apply');
  IF v_error NOT LIKE '%Savings goal balance changed%' THEN
    RAISE EXCEPTION 'FAIL: stale plan did not fail its revision CAS: %', v_error;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.transaction tx
  WHERE tx.id = v_transaction_id
    AND tx.budget_line_id = v_line_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: realization was detached or lost';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.budget_line bl
  WHERE bl.id = v_line_id
    AND bl.is_savings_goal_plan_adjustment;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: stale plan deleted the realized forecast';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.savings_goal_plan_withdrawal w
  WHERE w.savings_goal_id = v_goal_id AND w.month = 6 AND w.year = 2030;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: stale plan wrote a second withdrawal representation';
  END IF;

  -- The guard above only holds while every entry point on that name demands a
  -- revision. An overload without one would silently be picked by any caller
  -- that omits the argument.
  SELECT count(*) INTO v_count
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'apply_savings_goal_plan_with_destinations'
    AND NOT ('p_expected_revision' = ANY(COALESCE(p.proargnames, '{}'::text[])));
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: % plan destination entry point(s) skip the revision CAS', v_count;
  END IF;

  -- ---------- 2. An earlier target date queued before a plan ----------
  -- An asynchronous connection takes its next query once its last result is read.
  PERFORM * FROM extensions.dblink_get_result('sg_plan_apply', false) AS done(result text);
  SELECT balance_revision INTO v_revision
  FROM public.savings_goal WHERE id = v_goal_id;
  PERFORM extensions.dblink_exec('sg_plan_holder', format(
    'BEGIN; UPDATE public.savings_goal SET name = name WHERE id = %L', v_goal_id
  ));
  PERFORM extensions.dblink_send_query('sg_plan_date', format($date$
    WITH claims AS (
      SELECT set_config('request.jwt.claims', %L, false)
    )
    SELECT public.release_savings_goal_lines(
      %L::uuid, 'freeze', ARRAY[%L]::uuid[], %s, '2031-06-01',
      '{"target_date": "2030-05-15"}'
    )::text
    FROM claims;
  $date$,
    json_build_object('sub', v_user_id::text)::text,
    v_goal_id, v_saving_line_id, 2030 * 12 + 6
  ));
  PERFORM pg_temp.wait_until_queued('sg_plan_date');
  PERFORM extensions.dblink_send_query('sg_plan_apply', format($plan$
    WITH claims AS (
      SELECT set_config('request.jwt.claims', %L, false)
    )
    SELECT public.apply_savings_goal_plan_with_destinations(
      %L::uuid, %s,
      jsonb_build_array(jsonb_build_object('budget_line_id', %L, 'amount', 'enc-plan')),
      '[]'::jsonb, %s
    )::text
    FROM claims;
  $plan$,
    json_build_object('sub', v_user_id::text)::text,
    v_goal_id, 2030 * 12 + 6, v_saving_line_id, v_revision
  ));
  PERFORM pg_temp.wait_until_queued('sg_plan_apply');
  PERFORM extensions.dblink_exec('sg_plan_holder', 'COMMIT');

  SELECT result INTO v_result
  FROM extensions.dblink_get_result('sg_plan_date') AS moved(result text);
  IF v_result::jsonb -> 'affected_line_ids' <> jsonb_build_array(v_saving_line_id) THEN
    RAISE EXCEPTION 'FAIL: the earlier date did not release the later line: %', v_result;
  END IF;
  PERFORM * FROM extensions.dblink_get_result('sg_plan_apply', false) AS applied(result text);
  v_error := extensions.dblink_error_message('sg_plan_apply');
  IF v_error NOT LIKE '%Savings goal balance changed%' THEN
    RAISE EXCEPTION 'FAIL: the plan made before the date moved was not refused: %', v_error;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.budget_line
    WHERE id = v_saving_line_id AND amount = 'enc-saving' AND savings_goal_id IS NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: the refused plan changed a released line';
  END IF;

  PERFORM extensions.dblink_disconnect(name)
  FROM unnest(extensions.dblink_get_connections()) AS name;
EXCEPTION WHEN OTHERS THEN
  PERFORM extensions.dblink_disconnect(name)
  FROM unnest(extensions.dblink_get_connections()) AS name;
  INSERT INTO savings_goal_plan_concurrency_error (message) VALUES (SQLERRM);
END $$;

-- The fixture was committed before the concurrent sessions could see it. Its
-- cleanup therefore lives in its own autocommitted statement too. A later
-- statement rethrows any captured failure only after this DELETE has committed.
DELETE FROM auth.users
WHERE id IN (SELECT user_id FROM savings_goal_plan_concurrency_fixture);

DO $$
DECLARE
  v_error text;
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM auth.users u
  JOIN savings_goal_plan_concurrency_fixture fixture ON fixture.user_id = u.id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: concurrency fixture cleanup left % auth user(s)', v_count;
  END IF;

  SELECT string_agg(message, E'\n') INTO v_error
  FROM savings_goal_plan_concurrency_error;
  IF v_error IS NOT NULL THEN
    RAISE EXCEPTION '%', v_error;
  END IF;

  RAISE NOTICE 'SAVINGS GOAL PLAN CONCURRENCY: ALL ASSERTIONS PASSED';
END $$;
