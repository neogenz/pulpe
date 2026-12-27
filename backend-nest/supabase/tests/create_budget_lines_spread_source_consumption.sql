-- Regression test for PUL-17 source-backed spread atomicity.
-- A consumed source must make a retry fail before any second fan-out is inserted,
-- and callers must not provide both source kinds in one request. A source
-- without target lines or owned by another person is refused, and a spread
-- without a source cannot be replayed under the same group.

BEGIN;

DO $$
DECLARE
  v_user_id uuid := gen_random_uuid();
  v_template_id uuid := gen_random_uuid();
  v_budget_id uuid := gen_random_uuid();
  v_source_id uuid := gen_random_uuid();
  v_first_group_id uuid := gen_random_uuid();
  v_retry_group_id uuid := gen_random_uuid();
  v_invalid_group_id uuid := gen_random_uuid();
  v_victim_id uuid := gen_random_uuid();
  v_victim_template_id uuid := gen_random_uuid();
  v_victim_budget_id uuid := gen_random_uuid();
  v_victim_source_id uuid := gen_random_uuid();
  v_cross_user_group_id uuid := gen_random_uuid();
  v_additive_group_id uuid := gen_random_uuid();
  v_lines jsonb;
  v_caught boolean;
  v_count int;
  v_errmsg text;
BEGIN
  INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
  VALUES (
    v_user_id,
    'spread-source-consumption@local.test',
    'fake',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated'
  );

  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_id::text)::text,
    true
  );

  INSERT INTO public.template (id, user_id, name, description, is_default)
  VALUES (v_template_id, v_user_id, 'Spread Test', '', false);

  INSERT INTO public.monthly_budget (
    id, user_id, template_id, month, year, description
  ) VALUES (
    v_budget_id, v_user_id, v_template_id, 6, 2026, 'June 2026'
  );

  INSERT INTO public.budget_line (
    id, budget_id, name, amount, kind, recurrence
  ) VALUES (
    v_source_id,
    v_budget_id,
    'Source',
    'CIPHERTEXT_SOURCE',
    'expense',
    'one_off'
  );

  v_lines := jsonb_build_array(
    jsonb_build_object(
      'budget_id', v_budget_id,
      'name', 'Spread tranche',
      'amount', 'CIPHERTEXT_TRANCHE',
      'kind', 'expense',
      'recurrence', 'one_off'
    )
  );

  PERFORM public.create_budget_lines_spread(
    p_spread_group_id := v_first_group_id,
    p_lines := v_lines,
    p_source_budget_line_id := v_source_id
  );

  SELECT count(*) INTO v_count
  FROM public.budget_line
  WHERE spread_group_id = v_first_group_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first fan-out expected 1 line, got %', v_count;
  END IF;

  v_caught := false;
  BEGIN
    PERFORM public.create_budget_lines_spread(
      p_spread_group_id := v_retry_group_id,
      p_lines := v_lines,
      p_source_budget_line_id := v_source_id
    );
  EXCEPTION WHEN OTHERS THEN
    v_caught := true;
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: retry with an already-consumed source did not raise';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.budget_line
  WHERE spread_group_id = v_retry_group_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: retry inserted % duplicate line(s)', v_count;
  END IF;

  v_caught := false;
  BEGIN
    PERFORM public.create_budget_lines_spread(
      p_spread_group_id := v_invalid_group_id,
      p_lines := v_lines,
      p_source_budget_line_id := gen_random_uuid(),
      p_source_transaction_id := gen_random_uuid()
    );
  EXCEPTION WHEN OTHERS THEN
    v_caught := true;
    v_errmsg := SQLERRM;
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: providing both source kinds did not raise';
  END IF;
  -- Pin the guard: passing two source kinds must trip the num_nonnulls check
  -- (raised before any DELETE), NOT the source-not-found path — otherwise the
  -- random UUIDs would make this test pass for the wrong reason.
  IF v_errmsg NOT LIKE '%Exactly one spread source type is allowed%' THEN
    RAISE EXCEPTION 'FAIL: expected dual-source guard, got %', v_errmsg;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.budget_line
  WHERE spread_group_id = v_invalid_group_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: invalid dual-source call inserted % line(s)', v_count;
  END IF;

  -- A source with no month to write to would be deleted for nothing.
  v_caught := false;
  BEGIN
    PERFORM public.create_budget_lines_spread(
      p_spread_group_id := v_invalid_group_id,
      p_source_budget_line_id := (
        SELECT id FROM public.budget_line WHERE spread_group_id = v_first_group_id
      )
    );
  EXCEPTION WHEN OTHERS THEN
    v_caught := SQLERRM LIKE '%Spread source provided with no target lines%';
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: a source without target lines was not refused';
  END IF;

  -- Cross-user IDOR: a source owned by another user must be invisible to the
  -- DELETE (mb.user_id = v_uid). The target lines stay on the
  -- attacker's own budget so the budget-access guard passes and execution
  -- reaches the source-consumption guard. The call must raise 'Spread source
  -- unavailable', leave the victim's source row intact, and insert nothing.
  INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
  VALUES (
    v_victim_id,
    'spread-source-victim@local.test',
    'fake',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated'
  );

  INSERT INTO public.template (id, user_id, name, description, is_default)
  VALUES (v_victim_template_id, v_victim_id, 'Victim Template', '', false);

  INSERT INTO public.monthly_budget (
    id, user_id, template_id, month, year, description
  ) VALUES (
    v_victim_budget_id, v_victim_id, v_victim_template_id, 6, 2026, 'Victim June 2026'
  );

  INSERT INTO public.budget_line (
    id, budget_id, name, amount, kind, recurrence
  ) VALUES (
    v_victim_source_id,
    v_victim_budget_id,
    'Victim Source',
    'CIPHERTEXT_VICTIM_SOURCE',
    'expense',
    'one_off'
  );

  v_caught := false;
  BEGIN
    PERFORM public.create_budget_lines_spread(
      p_spread_group_id := v_cross_user_group_id,
      p_lines := v_lines,
      p_source_budget_line_id := v_victim_source_id
    );
  EXCEPTION WHEN OTHERS THEN
    v_caught := true;
    v_errmsg := SQLERRM;
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: spread with a cross-user source did not raise';
  END IF;

  -- Pin the SQL→TS error contract: the repository matches this exact message
  -- (SPREAD_SOURCE_UNAVAILABLE_RPC_MESSAGE) to map the conflict to a 409. A
  -- rename here must break this test, not silently degrade the API to a 500.
  IF v_errmsg NOT LIKE '%Spread source unavailable%' THEN
    RAISE EXCEPTION 'FAIL: expected "Spread source unavailable", got %', v_errmsg;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.budget_line
  WHERE id = v_victim_source_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: cross-user source was deleted (IDOR), rows left = %', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.budget_line
  WHERE spread_group_id = v_cross_user_group_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: cross-user spread inserted % line(s)', v_count;
  END IF;

  -- PUL-17 idempotency: the SOURCELESS additive create flow has no source DELETE
  -- to serialize on, so the dup-group guard is what makes a retry safe. Replaying
  -- the SAME spread_group_id (no source) must RAISE 'Spread group already exists'
  -- and leave the group untouched (still 1 line) — the application catches this
  -- and serves the existing lines (replay 200) instead of duplicating the group.
  PERFORM public.create_budget_lines_spread(
    p_spread_group_id := v_additive_group_id,
    p_lines := v_lines
  );

  SELECT count(*) INTO v_count
  FROM public.budget_line
  WHERE spread_group_id = v_additive_group_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first additive fan-out expected 1 line, got %', v_count;
  END IF;

  v_caught := false;
  BEGIN
    PERFORM public.create_budget_lines_spread(
      p_spread_group_id := v_additive_group_id,
      p_lines := v_lines
    );
  EXCEPTION WHEN OTHERS THEN
    v_caught := true;
    v_errmsg := SQLERRM;
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'FAIL: replaying a spread_group_id did not raise the dup-group guard';
  END IF;
  -- Pin the SQL→TS contract: the repository matches this exact message
  -- (SPREAD_GROUP_EXISTS_RPC_MESSAGE) to raise a typed ClientKeyAlreadyUsedError.
  IF v_errmsg NOT LIKE '%Spread group already exists%' THEN
    RAISE EXCEPTION 'FAIL: expected "Spread group already exists", got %', v_errmsg;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.budget_line
  WHERE spread_group_id = v_additive_group_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: replay inserted a duplicate group, lines now = %', v_count;
  END IF;

  RAISE NOTICE 'SOURCE CONSUMPTION: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
