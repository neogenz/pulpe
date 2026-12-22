-- Virements entre mes comptes (PUL-393): a rolling-deploy legacy rekey (v1 to
-- v4) must fail before mutating any ciphertext or key_check once the person
-- holds a transfer. v5 must refuse a payload that misses a transfer or names
-- one that is not theirs, then rekey transfers with the rest and write
-- key_check last. People without a transfer still rekey through every version.
BEGIN;

DO $$
DECLARE
  v_holder_id uuid := gen_random_uuid();
  v_other_id uuid := gen_random_uuid();
  v_plain_id uuid := gen_random_uuid();
  v_snapshot_only_id uuid := gen_random_uuid();
  v_goal_id uuid := gen_random_uuid();
  v_compte_id uuid := gen_random_uuid();
  v_revolut_id uuid := gen_random_uuid();
  v_other_compte_id uuid := gen_random_uuid();
  v_other_savings_id uuid := gen_random_uuid();
  v_lone_asset_id uuid := gen_random_uuid();
  v_compte_snapshot_id uuid := gen_random_uuid();
  v_revolut_snapshot_id uuid := gen_random_uuid();
  v_lone_snapshot_id uuid := gen_random_uuid();
  v_transfer_id uuid := gen_random_uuid();
  v_orphan_id uuid := gen_random_uuid();
  v_other_transfer_id uuid := gen_random_uuid();
  v_goals jsonb;
  v_snapshots jsonb;
  v_message text;
  v_state text;
  v_before constant text :=
    'goal-before|snap-compte-before,snap-revolut-before|orphan-before,transfer-before|check-before';
  v_definition text;
BEGIN
  INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
  VALUES
    (v_holder_id, 'rekey-transfer-holder@local.test', 'fake',
     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
    (v_other_id, 'rekey-transfer-other@local.test', 'fake',
     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
    (v_plain_id, 'rekey-transfer-plain@local.test', 'fake',
     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
    (v_snapshot_only_id, 'rekey-transfer-snapshot@local.test', 'fake',
     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
  INSERT INTO public.user_encryption_key (user_id, salt, key_check)
  VALUES (v_holder_id, 'salt-holder', 'check-before'),
         (v_other_id, 'salt-other', 'check-other'),
         (v_plain_id, 'salt-plain', 'check-plain'),
         (v_snapshot_only_id, 'salt-snapshot', 'check-snapshot');
  INSERT INTO public.savings_goal (
    id, user_id, name, target_amount, target_date, status
  ) VALUES (
    v_goal_id, v_holder_id, 'Maison', 'goal-before', '2031-06-01', 'ACTIVE'
  );
  INSERT INTO public.asset_category (id, user_id, name)
  VALUES (v_holder_id, v_holder_id, 'Comptes'),
         (v_other_id, v_other_id, 'Comptes'),
         (v_snapshot_only_id, v_snapshot_only_id, 'Comptes');
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction)
  VALUES
    (v_compte_id, v_holder_id, v_holder_id, 'Compte courant', 'CHF', 'own'),
    (v_revolut_id, v_holder_id, v_holder_id, 'Revolut', 'CHF', 'own'),
    (v_other_compte_id, v_other_id, v_other_id, 'Compte', 'CHF', 'own'),
    (v_other_savings_id, v_other_id, v_other_id, 'Épargne', 'CHF', 'own'),
    (v_lone_asset_id, v_snapshot_only_id, v_snapshot_only_id, 'Livret', 'CHF', 'own');
  INSERT INTO public.asset_snapshot (id, user_id, asset_id, value)
  VALUES
    (v_compte_snapshot_id, v_holder_id, v_compte_id, 'snap-compte-before'),
    (v_revolut_snapshot_id, v_holder_id, v_revolut_id, 'snap-revolut-before'),
    (v_lone_snapshot_id, v_snapshot_only_id, v_lone_asset_id, 'lone-before');
  -- The orphan's two accounts were deleted: its amount is still ciphertext.
  INSERT INTO public.asset_transfer (id, user_id, from_asset_id, to_asset_id, amount)
  VALUES
    (v_transfer_id, v_holder_id, v_compte_id, v_revolut_id, 'transfer-before'),
    (v_orphan_id, v_holder_id, NULL, NULL, 'orphan-before'),
    (v_other_transfer_id, v_other_id, v_other_compte_id, v_other_savings_id, 'other-before');

  v_goals := jsonb_build_array(jsonb_build_object(
    'id', v_goal_id, 'target_amount', 'goal-legacy',
    'original_target_amount', NULL, 'initial_amount', NULL
  ));
  v_snapshots := jsonb_build_array(
    jsonb_build_object('id', v_compte_snapshot_id, 'value', 'snap-compte-legacy'),
    jsonb_build_object('id', v_revolut_snapshot_id, 'value', 'snap-revolut-legacy')
  );

  -- v1 to v4 never read transfers: each must refuse and touch nothing. v3 and
  -- v4 carry every snapshot, so only the transfers can stop them.
  FOR i IN 1..4 LOOP
    v_message := NULL;
    BEGIN
      CASE i
        WHEN 1 THEN
          PERFORM public.rekey_user_encrypted_data(
            v_holder_id, p_savings_goals => v_goals, p_key_check => 'check-legacy'
          );
        WHEN 2 THEN
          PERFORM public.rekey_user_encrypted_data_with_plan_withdrawals(
            v_holder_id, p_savings_goals => v_goals, p_key_check => 'check-legacy'
          );
        WHEN 3 THEN
          PERFORM public.rekey_user_encrypted_data_with_asset_snapshots(
            v_holder_id, p_asset_snapshots => v_snapshots,
            p_savings_goals => v_goals, p_key_check => 'check-legacy'
          );
        ELSE
          PERFORM public.rekey_user_encrypted_data_with_starting_amount(
            v_holder_id, p_asset_snapshots => v_snapshots,
            p_savings_goals => v_goals, p_key_check => 'check-legacy'
          );
      END CASE;
    EXCEPTION WHEN OTHERS THEN
      v_message := SQLERRM;
    END;

    SELECT concat_ws('|',
      (SELECT target_amount FROM public.savings_goal WHERE id = v_goal_id),
      (SELECT string_agg(value, ',' ORDER BY value) FROM public.asset_snapshot WHERE user_id = v_holder_id),
      (SELECT string_agg(amount, ',' ORDER BY amount) FROM public.asset_transfer WHERE user_id = v_holder_id),
      (SELECT key_check FROM public.user_encryption_key WHERE user_id = v_holder_id)
    ) INTO v_state;

    IF v_message IS DISTINCT FROM (CASE WHEN i <= 2
        THEN 'rekey: asset snapshot requires v3'
        ELSE 'rekey: asset transfers require v5' END)
      OR v_state IS DISTINCT FROM v_before
    THEN
      RAISE EXCEPTION 'FAIL: v% rekey committed a split-key vault (%; %)', i, v_message, v_state;
    END IF;
  END LOOP;

  -- The backend reads its payload before v5 takes the table lock. A transfer
  -- noted in that window is absent from the payload, so v5 counts it under
  -- the lock and refuses.
  v_message := NULL;
  BEGIN
    PERFORM public.rekey_user_encrypted_data_with_asset_transfers(
      v_holder_id,
      p_asset_transfers => jsonb_build_array(
        jsonb_build_object('id', v_transfer_id, 'amount', 'transfer-stale')
      ),
      p_asset_snapshots => v_snapshots,
      p_savings_goals => v_goals,
      p_key_check => 'check-stale'
    );
  EXCEPTION WHEN OTHERS THEN
    v_message := SQLERRM;
  END;

  SELECT concat_ws('|',
    (SELECT target_amount FROM public.savings_goal WHERE id = v_goal_id),
    (SELECT string_agg(value, ',' ORDER BY value) FROM public.asset_snapshot WHERE user_id = v_holder_id),
    (SELECT string_agg(amount, ',' ORDER BY amount) FROM public.asset_transfer WHERE user_id = v_holder_id),
    (SELECT key_check FROM public.user_encryption_key WHERE user_id = v_holder_id)
  ) INTO v_state;
  IF v_message IS DISTINCT FROM 'rekey: asset_transfer holds 2 rows, payload carries 1'
    OR v_state IS DISTINCT FROM v_before
  THEN
    RAISE EXCEPTION 'FAIL: a payload missing a transfer certified a new key (%; %)', v_message, v_state;
  END IF;

  -- Another person's transfer in place of the orphan: the count matches, the
  -- update by id and owner does not, and the other person's amount is safe.
  v_message := NULL;
  BEGIN
    PERFORM public.rekey_user_encrypted_data_with_asset_transfers(
      v_holder_id,
      p_asset_transfers => jsonb_build_array(
        jsonb_build_object('id', v_transfer_id, 'amount', 'transfer-forged'),
        jsonb_build_object('id', v_other_transfer_id, 'amount', 'forged')
      ),
      p_asset_snapshots => v_snapshots,
      p_savings_goals => v_goals,
      p_key_check => 'check-forged'
    );
  EXCEPTION WHEN OTHERS THEN
    v_message := SQLERRM;
  END;

  SELECT concat_ws('|',
    (SELECT target_amount FROM public.savings_goal WHERE id = v_goal_id),
    (SELECT string_agg(value, ',' ORDER BY value) FROM public.asset_snapshot WHERE user_id = v_holder_id),
    (SELECT string_agg(amount, ',' ORDER BY amount) FROM public.asset_transfer WHERE user_id = v_holder_id),
    (SELECT key_check FROM public.user_encryption_key WHERE user_id = v_holder_id)
  ) INTO v_state;
  IF v_message IS DISTINCT FROM 'rekey: asset_transfer expected 2 rows, got 1'
    OR v_state IS DISTINCT FROM v_before
    OR (SELECT amount FROM public.asset_transfer WHERE id = v_other_transfer_id)
      IS DISTINCT FROM 'other-before'
  THEN
    RAISE EXCEPTION 'FAIL: a forged transfer id certified a new key (%; %)', v_message, v_state;
  END IF;

  -- The full payload rewrites transfers, snapshots and goals, then key_check.
  PERFORM public.rekey_user_encrypted_data_with_asset_transfers(
    v_holder_id,
    p_asset_transfers => jsonb_build_array(
      jsonb_build_object('id', v_transfer_id, 'amount', 'transfer-v5'),
      jsonb_build_object('id', v_orphan_id, 'amount', 'orphan-v5')
    ),
    p_asset_snapshots => jsonb_build_array(
      jsonb_build_object('id', v_compte_snapshot_id, 'value', 'snap-compte-v5'),
      jsonb_build_object('id', v_revolut_snapshot_id, 'value', 'snap-revolut-v5')
    ),
    p_savings_goals => jsonb_build_array(jsonb_build_object(
      'id', v_goal_id, 'target_amount', 'goal-v5',
      'original_target_amount', NULL, 'initial_amount', NULL
    )),
    p_key_check => 'check-v5'
  );

  SELECT concat_ws('|',
    (SELECT target_amount FROM public.savings_goal WHERE id = v_goal_id),
    (SELECT string_agg(value, ',' ORDER BY value) FROM public.asset_snapshot WHERE user_id = v_holder_id),
    (SELECT string_agg(amount, ',' ORDER BY amount) FROM public.asset_transfer WHERE user_id = v_holder_id),
    (SELECT key_check FROM public.user_encryption_key WHERE user_id = v_holder_id)
  ) INTO v_state;
  IF v_state IS DISTINCT FROM 'goal-v5|snap-compte-v5,snap-revolut-v5|orphan-v5,transfer-v5|check-v5'
    OR (SELECT amount FROM public.asset_transfer WHERE id = v_other_transfer_id)
      IS DISTINCT FROM 'other-before'
  THEN
    RAISE EXCEPTION 'FAIL: v5 rekey did not commit one coherent vault (%)', v_state;
  END IF;

  -- key_check is certified only once every table has passed its assertions.
  v_definition := pg_get_functiondef(to_regprocedure(
    'public.rekey_user_encrypted_data_with_asset_transfers(uuid,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text)'
  ));
  IF position('UPDATE public.user_encryption_key' in v_definition)
    < position('UPDATE public.asset_transfer' in v_definition)
  THEN
    RAISE EXCEPTION 'FAIL: v5 must write key_check after the transfers';
  END IF;

  -- No transfer: every version still rekeys. v1 and v2 refuse snapshots, so
  -- they run for a person without any; v3, v4 and v5 for one with a snapshot.
  PERFORM public.rekey_user_encrypted_data(v_plain_id, p_key_check => 'check-plain-v1');
  IF (SELECT key_check FROM public.user_encryption_key WHERE user_id = v_plain_id)
    IS DISTINCT FROM 'check-plain-v1'
  THEN
    RAISE EXCEPTION 'FAIL: v1 must still rekey a person without transfer';
  END IF;
  PERFORM public.rekey_user_encrypted_data_with_plan_withdrawals(
    v_plain_id, p_key_check => 'check-plain-v2'
  );
  IF (SELECT key_check FROM public.user_encryption_key WHERE user_id = v_plain_id)
    IS DISTINCT FROM 'check-plain-v2'
  THEN
    RAISE EXCEPTION 'FAIL: v2 must still rekey a person without transfer';
  END IF;

  FOR i IN 3..5 LOOP
    CASE i
      WHEN 3 THEN
        PERFORM public.rekey_user_encrypted_data_with_asset_snapshots(
          v_snapshot_only_id,
          p_asset_snapshots => jsonb_build_array(
            jsonb_build_object('id', v_lone_snapshot_id, 'value', 'lone-v3')
          ),
          p_key_check => 'check-snapshot-v3'
        );
      WHEN 4 THEN
        PERFORM public.rekey_user_encrypted_data_with_starting_amount(
          v_snapshot_only_id,
          p_asset_snapshots => jsonb_build_array(
            jsonb_build_object('id', v_lone_snapshot_id, 'value', 'lone-v4')
          ),
          p_key_check => 'check-snapshot-v4'
        );
      ELSE
        PERFORM public.rekey_user_encrypted_data_with_asset_transfers(
          v_snapshot_only_id,
          p_asset_snapshots => jsonb_build_array(
            jsonb_build_object('id', v_lone_snapshot_id, 'value', 'lone-v5')
          ),
          p_key_check => 'check-snapshot-v5'
        );
    END CASE;

    SELECT concat_ws('|',
      (SELECT value FROM public.asset_snapshot WHERE id = v_lone_snapshot_id),
      (SELECT key_check FROM public.user_encryption_key WHERE user_id = v_snapshot_only_id)
    ) INTO v_state;
    IF v_state IS DISTINCT FROM format('lone-v%s|check-snapshot-v%s', i, i) THEN
      RAISE EXCEPTION 'FAIL: v% must still rekey a person without transfer (%)', i, v_state;
    END IF;
  END LOOP;

  -- v5 is the service's alone, like v1 to v4.
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = to_regprocedure(
      'public.rekey_user_encrypted_data_with_asset_transfers(uuid,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text)'
    )
      AND p.prosecdef
      AND 'search_path=""' = ANY(p.proconfig)
      AND p.proowner = 'postgres'::regrole
  ) THEN
    RAISE EXCEPTION 'FAIL: v5 must be a hardened definer owned by postgres';
  END IF;
  IF has_function_privilege('anon',
      'public.rekey_user_encrypted_data_with_asset_transfers(uuid,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text)',
      'EXECUTE')
    OR has_function_privilege('authenticated',
      'public.rekey_user_encrypted_data_with_asset_transfers(uuid,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text)',
      'EXECUTE')
    OR NOT has_function_privilege('service_role',
      'public.rekey_user_encrypted_data_with_asset_transfers(uuid,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text)',
      'EXECUTE')
    OR has_function_privilege('authenticated',
      'public.rekey_user_encrypted_data_with_starting_amount(uuid,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text)',
      'EXECUTE')
    OR NOT has_function_privilege('service_role',
      'public.rekey_user_encrypted_data_with_starting_amount(uuid,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text)',
      'EXECUTE')
  THEN
    RAISE EXCEPTION 'FAIL: v4 and v5 must stay executable by service_role only';
  END IF;

  RAISE NOTICE 'REKEY ASSET TRANSFER ROLLING DEPLOY: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
