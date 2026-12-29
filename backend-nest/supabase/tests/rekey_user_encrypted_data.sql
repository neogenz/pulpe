-- A PIN change re-encrypts every amount of one person or nothing at all. Every
-- refusal below must leave each amount and key_check as they were: a half-moved
-- vault can never be opened again.
BEGIN;

-- One row in each encrypted table, every ciphertext tagged with p_tag.
CREATE FUNCTION pg_temp.seed_vault(p_user_id uuid, p_tag text) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
  VALUES (p_user_id, p_user_id || '@local.test', 'fake',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
  INSERT INTO public.user_encryption_key (user_id, salt, key_check)
  VALUES (p_user_id, 'salt', p_tag);
  INSERT INTO public.template (id, user_id, name, description, is_default)
  VALUES (p_user_id, p_user_id, 'Mois Type', '', false);
  INSERT INTO public.monthly_budget (id, user_id, template_id, month, year, description, ending_balance)
  VALUES (p_user_id, p_user_id, p_user_id, 6, 2030, '', p_tag);
  INSERT INTO public.savings_goal (id, user_id, name, target_amount, original_target_amount, initial_amount, original_currency, target_currency, exchange_rate, target_date, status, priority)
  VALUES (p_user_id, p_user_id, 'Maison', p_tag, p_tag, p_tag, 'EUR', 'CHF', 1, '2031-06-01', 'ACTIVE', 'HIGH');
  INSERT INTO public.savings_goal_plan_withdrawal (id, savings_goal_id, user_id, month, year, amount)
  VALUES (p_user_id, p_user_id, p_user_id, 6, 2030, p_tag);
  INSERT INTO public.template_line (id, template_id, name, amount, original_amount, original_currency, target_currency, exchange_rate, kind, recurrence, description)
  VALUES (p_user_id, p_user_id, 'Loyer', p_tag, p_tag, 'EUR', 'CHF', 1, 'expense', 'fixed', '');
  INSERT INTO public.budget_line (id, budget_id, name, amount, original_amount, kind, recurrence)
  VALUES (p_user_id, p_user_id, 'Loyer', p_tag, NULL, 'expense', 'fixed');
  INSERT INTO public.transaction (id, budget_id, name, amount, original_amount, original_currency, target_currency, exchange_rate, kind, transaction_date)
  VALUES (p_user_id, p_user_id, 'Courses', p_tag, p_tag, 'EUR', 'CHF', 1, 'expense', now());
  INSERT INTO public.asset_category (id, user_id, name) VALUES (p_user_id, p_user_id, 'Comptes');
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction)
  VALUES (p_user_id, p_user_id, p_user_id, 'Compte', 'CHF', 'own');
  INSERT INTO public.asset_snapshot (id, user_id, asset_id, value)
  VALUES (p_user_id, p_user_id, p_user_id, p_tag);
  -- Both accounts were deleted since: the amount is still ciphertext.
  INSERT INTO public.asset_transfer (id, user_id, from_asset_id, to_asset_id, amount)
  VALUES (p_user_id, p_user_id, NULL, NULL, p_tag);
$$;

CREATE FUNCTION pg_temp.payload(p_id uuid, p_tag text) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'budget_line', jsonb_build_array(jsonb_build_object('id', p_id, 'amount', p_tag, 'original_amount', NULL)),
    'transaction', jsonb_build_array(jsonb_build_object('id', p_id, 'amount', p_tag, 'original_amount', p_tag)),
    'template_line', jsonb_build_array(jsonb_build_object('id', p_id, 'amount', p_tag, 'original_amount', p_tag)),
    'savings_goal', jsonb_build_array(jsonb_build_object(
      'id', p_id, 'target_amount', p_tag, 'original_target_amount', p_tag, 'initial_amount', p_tag)),
    'monthly_budget', jsonb_build_array(jsonb_build_object('id', p_id, 'ending_balance', p_tag)),
    'savings_goal_plan_withdrawal', jsonb_build_array(jsonb_build_object('id', p_id, 'amount', p_tag)),
    'asset_snapshot', jsonb_build_array(jsonb_build_object('id', p_id, 'value', p_tag)),
    'asset_transfer', jsonb_build_array(jsonb_build_object('id', p_id, 'amount', p_tag))
  );
$$;

-- Every ciphertext of the person, then key_check: thirteen values and one null.
CREATE FUNCTION pg_temp.vault(p_id uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT concat_ws('|', bl.amount, COALESCE(bl.original_amount, '-'),
    tx.amount, tx.original_amount, tl.amount, tl.original_amount,
    sg.target_amount, sg.original_target_amount, sg.initial_amount,
    mb.ending_balance, w.amount, s.value, t.amount, k.key_check)
  FROM public.budget_line bl, public.transaction tx, public.template_line tl,
       public.savings_goal sg, public.monthly_budget mb,
       public.savings_goal_plan_withdrawal w, public.asset_snapshot s,
       public.asset_transfer t, public.user_encryption_key k
  WHERE bl.id = p_id AND tx.id = p_id AND tl.id = p_id AND sg.id = p_id
    AND mb.id = p_id AND w.id = p_id AND s.id = p_id AND t.id = p_id
    AND k.user_id = p_id;
$$;

CREATE FUNCTION pg_temp.expect_refusal(
  p_case text, p_user_id uuid, p_payload jsonb, p_message text
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_before constant text := pg_temp.vault(p_user_id);
  v_message text;
BEGIN
  BEGIN
    PERFORM public.rekey_user_encrypted_data(p_user_id, p_payload, 'refused');
  EXCEPTION WHEN OTHERS THEN
    v_message := SQLERRM;
  END;
  IF v_message IS DISTINCT FROM p_message
    OR pg_temp.vault(p_user_id) IS DISTINCT FROM v_before
  THEN
    RAISE EXCEPTION 'FAIL: % (%; %)', p_case, v_message, pg_temp.vault(p_user_id);
  END IF;
END;
$$;

DO $$
DECLARE
  v_user_id constant uuid := gen_random_uuid();
  v_other_id constant uuid := gen_random_uuid();
  v_empty_id constant uuid := gen_random_uuid();
  v_full constant jsonb := pg_temp.payload(v_user_id, 'new');
  v_table text;
  v_signature constant text := 'public.rekey_user_encrypted_data(uuid,jsonb,text)';
BEGIN
  PERFORM pg_temp.seed_vault(v_user_id, 'old');
  PERFORM pg_temp.seed_vault(v_other_id, 'other');

  FOR v_table IN SELECT jsonb_object_keys(v_full) LOOP
    PERFORM pg_temp.expect_refusal(
      v_table || ' missing from the payload', v_user_id, v_full - v_table,
      format('rekey: %s holds 1 rows, payload carries 0', v_table)
    );
    -- The count matches, the owner does not: nobody can rewrite someone else.
    PERFORM pg_temp.expect_refusal(
      v_table || ' of another person', v_user_id,
      jsonb_set(v_full, ARRAY[v_table, '0', 'id'], to_jsonb(v_other_id)),
      format('rekey: %s expected 1 rows, got 0', v_table)
    );
  END LOOP;
  PERFORM pg_temp.expect_refusal(
    'a table this function does not know', v_user_id,
    v_full || '{"new_table": []}', 'rekey: payload names unknown tables'
  );
  PERFORM pg_temp.expect_refusal(
    'no user', NULL, v_full, 'rekey: p_user_id and p_key_check are required'
  );

  INSERT INTO public.user_reconciliation (user_id, starting_amount)
  VALUES (v_user_id, 'old');
  PERFORM pg_temp.expect_refusal(
    'an amount no payload carries', v_user_id, v_full,
    'rekey: user_reconciliation still holds a starting amount'
  );
  UPDATE public.user_reconciliation SET starting_amount = NULL WHERE user_id = v_user_id;

  PERFORM public.rekey_user_encrypted_data(v_user_id, v_full, 'new');
  IF (SELECT priority FROM public.savings_goal WHERE id = v_user_id) IS DISTINCT FROM 'HIGH' THEN
    RAISE EXCEPTION 'FAIL: rekey changed the saved priority';
  END IF;
  IF pg_temp.vault(v_user_id) IS DISTINCT FROM
    'new|-|new|new|new|new|new|new|new|new|new|new|new|new'
  THEN
    RAISE EXCEPTION 'FAIL: the new key does not cover every amount (%)', pg_temp.vault(v_user_id);
  END IF;
  IF pg_temp.vault(v_other_id) IS DISTINCT FROM
    'other|-|other|other|other|other|other|other|other|other|other|other|other|other'
  THEN
    RAISE EXCEPTION 'FAIL: another person was rekeyed (%)', pg_temp.vault(v_other_id);
  END IF;

  INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
  VALUES (v_empty_id, 'rekey-empty@local.test', 'fake',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
  INSERT INTO public.user_encryption_key (user_id, salt, key_check)
  VALUES (v_empty_id, 'salt', 'old');
  PERFORM public.rekey_user_encrypted_data(v_empty_id, '{}', 'new');
  IF (SELECT key_check FROM public.user_encryption_key WHERE user_id = v_empty_id)
    IS DISTINCT FROM 'new'
  THEN
    RAISE EXCEPTION 'FAIL: a person without any amount cannot change PIN';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = to_regprocedure(v_signature)
      AND p.prosecdef
      AND 'search_path=""' = ANY(p.proconfig)
      AND p.proowner = 'postgres'::regrole
  )
    OR has_function_privilege('anon', v_signature, 'EXECUTE')
    OR has_function_privilege('authenticated', v_signature, 'EXECUTE')
    OR NOT has_function_privilege('service_role', v_signature, 'EXECUTE')
  THEN
    RAISE EXCEPTION 'FAIL: the rekey must stay a hardened definer for service_role only';
  END IF;

  RAISE NOTICE 'REKEY USER ENCRYPTED DATA: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
