-- Counterpart asset link on free transactions (PUL-396):
-- CHECK constraints (`account_id <> asset_id`, allocated no asset, withdrawal
-- no asset), `enforce_transaction_asset_link` trigger (owner + debt expense-only),
-- `carry_account_to_freed_transactions` copying both `account_id` and `asset_id`
-- (including asset-only prévisions), `update_transaction_with_tags` persisting
-- `asset_id`, a postpone keeping `asset_id`, `list_asset_movements_for` / `list_asset_movements` returning
-- `asset_id`-linked free movements (with or without `account_id`), and
-- `ON DELETE SET NULL`.
BEGIN;

CREATE FUNCTION public.test_expect_refusal(p_sql text, p_message text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_message text;
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    v_message := SQLERRM;
  END;
  IF v_message IS NULL THEN
    RAISE EXCEPTION 'FAIL: expected "%" but the statement succeeded: %', p_message, p_sql;
  END IF;
  IF v_message <> p_message THEN
    RAISE EXCEPTION 'FAIL: expected "%" but got "%": %', p_message, v_message, p_sql;
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.test_expect_refusal(text, text) TO authenticated;

SELECT set_config('test.owner_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_asset_id', gen_random_uuid()::text, true);

INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
VALUES
  (current_setting('test.owner_id')::uuid, 'tx-asset-owner@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (current_setting('test.other_id')::uuid, 'tx-asset-other@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

DO $$
DECLARE
  v_other_id uuid := current_setting('test.other_id')::uuid;
  v_other_asset_id uuid := current_setting('test.other_asset_id')::uuid;
  v_category_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.asset_category (id, user_id, name)
  VALUES (v_category_id, v_other_id, 'Comptes');
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction)
  VALUES (v_other_asset_id, v_other_id, v_category_id, 'Autre compte', 'CHF', 'own');
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner_id'))::text,
  true
);

DO $$
DECLARE
  v_owner_id uuid := current_setting('test.owner_id')::uuid;
  v_other_asset_id uuid := current_setting('test.other_asset_id')::uuid;
  v_since timestamptz := '2026-12-01 00:00+00';
  v_after timestamptz := '2026-12-08 10:00+00';
  v_category_id uuid := gen_random_uuid();
  v_compte_id uuid := gen_random_uuid();
  v_pilier_id uuid := gen_random_uuid();
  v_livret_id uuid := gen_random_uuid();
  v_credit_id uuid := gen_random_uuid();
  v_template_id uuid := gen_random_uuid();
  v_budget_id uuid := gen_random_uuid();
  v_goal_id uuid := gen_random_uuid();
  v_tag_id uuid := gen_random_uuid();
  v_alloc_line_id uuid := gen_random_uuid();
  v_both_line_id uuid := gen_random_uuid();
  v_asset_only_line_id uuid := gen_random_uuid();
  v_freed_both_tx uuid := gen_random_uuid();
  v_freed_asset_only_tx uuid := gen_random_uuid();
  v_tx_both uuid := gen_random_uuid();
  v_tx_asset_only uuid := gen_random_uuid();
  v_tx_debt uuid := gen_random_uuid();
  v_tx_postponed uuid := gen_random_uuid();
  v_next_budget_id uuid := gen_random_uuid();
  v_updated public.transaction%ROWTYPE;
  v_listed text[];
BEGIN
  INSERT INTO public.asset_category (id, user_id, name)
  VALUES (v_category_id, v_owner_id, 'Comptes');
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction, separated_from_budget)
  VALUES
    (v_compte_id, v_owner_id, v_category_id, 'Compte courant', 'CHF', 'own', false),
    (v_pilier_id, v_owner_id, v_category_id, '3ème pilier', 'CHF', 'own', true),
    (v_livret_id, v_owner_id, v_category_id, 'Livret', 'CHF', 'own', false),
    (v_credit_id, v_owner_id, v_category_id, 'Crédit auto', 'CHF', 'owe', false);
  INSERT INTO public.template (id, user_id, name, description, is_default)
  VALUES (v_template_id, v_owner_id, 'Modèle', '', false);
  INSERT INTO public.monthly_budget (id, user_id, template_id, month, year, description)
  VALUES (v_budget_id, v_owner_id, v_template_id, 12, 2026, 'Décembre');
  INSERT INTO public.savings_goal (id, user_id, name, status)
  VALUES (v_goal_id, v_owner_id, 'Vacances', 'ACTIVE');
  INSERT INTO public.tag (id, user_id, name)
  VALUES (v_tag_id, v_owner_id, 'Épargne');
  INSERT INTO public.budget_line (id, budget_id, name, amount, kind, recurrence)
  VALUES (v_alloc_line_id, v_budget_id, 'Courses', 'c', 'expense', 'one_off');

  -- ---------- 1. CHECK constraints ----------
  PERFORM public.test_expect_refusal(format(
    $f$INSERT INTO public.transaction (budget_id, name, amount, kind, account_id, asset_id)
       VALUES (%L, 'Same', 'c', 'saving', %L, %L)$f$,
    v_budget_id, v_pilier_id, v_pilier_id),
    'new row for relation "transaction" violates check constraint "transaction_account_not_asset"');

  PERFORM public.test_expect_refusal(format(
    $f$INSERT INTO public.transaction (budget_id, budget_line_id, name, amount, kind, asset_id)
       VALUES (%L, %L, 'Allocated', 'c', 'expense', %L)$f$,
    v_budget_id, v_alloc_line_id, v_pilier_id),
    'new row for relation "transaction" violates check constraint "transaction_allocated_no_asset"');

  PERFORM public.test_expect_refusal(format(
    $f$INSERT INTO public.transaction (budget_id, name, amount, kind, source_savings_goal_id, source_savings_goal_name, asset_id)
       VALUES (%L, 'Retrait', 'c', 'income', %L, 'Vacances', %L)$f$,
    v_budget_id, v_goal_id, v_pilier_id),
    'new row for relation "transaction" violates check constraint "transaction_withdrawal_no_asset"');

  -- ---------- 2. enforce_transaction_asset_link trigger ----------
  PERFORM public.test_expect_refusal(format(
    $f$INSERT INTO public.transaction (budget_id, name, amount, kind, asset_id)
       VALUES (%L, 'Foreign', 'c', 'saving', %L)$f$,
    v_budget_id, v_other_asset_id), 'Asset access denied');

  PERFORM public.test_expect_refusal(format(
    $f$INSERT INTO public.transaction (budget_id, name, amount, kind, asset_id)
       VALUES (%L, 'Debt saving', 'c', 'saving', %L)$f$,
    v_budget_id, v_credit_id), 'Asset direction does not match the line kind');

  PERFORM public.test_expect_refusal(format(
    $f$INSERT INTO public.transaction (budget_id, name, amount, kind, asset_id)
       VALUES (%L, 'Debt income', 'c', 'income', %L)$f$,
    v_budget_id, v_credit_id), 'Asset direction does not match the line kind');

  -- Valid links: both accounts, asset-only, expense on debt.
  INSERT INTO public.transaction (id, budget_id, name, amount, kind, checked_at, account_id, asset_id)
  VALUES
    (v_tx_both, v_budget_id, 'Virement vers 3ème pilier', 'c', 'saving', v_after, v_compte_id, v_pilier_id),
    (v_tx_asset_only, v_budget_id, 'Versement sans compte', 'c', 'saving', v_after, NULL, v_pilier_id),
    (v_tx_debt, v_budget_id, 'Remboursement crédit', 'c', 'expense', v_after, v_compte_id, v_credit_id);

  -- Changing kind from expense to saving on a debt is refused by the trigger.
  PERFORM public.test_expect_refusal(format(
    $f$UPDATE public.transaction SET kind = 'saving' WHERE id = %L$f$,
    v_tx_debt), 'Asset direction does not match the line kind');

  -- ---------- 3. list_asset_movements_for & list_asset_movements ----------
  SELECT array_agg(m.movement || ':' || m.id || ':' || COALESCE(m.account_id::text, '-') || ':' || COALESCE(m.asset_id::text, '-') ORDER BY m.id)
  INTO v_listed
  FROM public.list_asset_movements_for(v_since, v_pilier_id) m;
  IF v_listed IS DISTINCT FROM (
    SELECT array_agg(x ORDER BY x) FROM unnest(ARRAY[
      'free:' || v_tx_asset_only || ':-:' || v_pilier_id,
      'free:' || v_tx_both || ':' || v_compte_id || ':' || v_pilier_id
    ]) x
  ) THEN
    RAISE EXCEPTION 'FAIL: list_asset_movements_for(pilier) returned %', v_listed;
  END IF;

  -- Without asset filter, list_asset_movements_for and list_asset_movements agree.
  IF EXISTS (
    SELECT movement, id, budget_line_id, kind, amount, checked_at, account_id, asset_id
    FROM public.list_asset_movements_for(v_since)
    EXCEPT ALL
    SELECT movement, id, budget_line_id, kind, amount, checked_at, account_id, asset_id
    FROM public.list_asset_movements(v_since)
  ) OR EXISTS (
    SELECT movement, id, budget_line_id, kind, amount, checked_at, account_id, asset_id
    FROM public.list_asset_movements(v_since)
    EXCEPT ALL
    SELECT movement, id, budget_line_id, kind, amount, checked_at, account_id, asset_id
    FROM public.list_asset_movements_for(v_since)
  ) THEN
    RAISE EXCEPTION 'FAIL: list_asset_movements_for and list_asset_movements must match';
  END IF;

  -- ---------- 4. update_transaction_with_tags preserves, sets and clears asset_id ----------
  SELECT * INTO v_updated
  FROM public.update_transaction_with_tags(v_tx_both, '{"name":"Renommé"}'::jsonb, ARRAY[v_tag_id]);
  IF v_updated.asset_id IS DISTINCT FROM v_pilier_id THEN
    RAISE EXCEPTION 'FAIL: omitting asset_id in update_transaction_with_tags must keep it, got %', v_updated.asset_id;
  END IF;

  SELECT * INTO v_updated
  FROM public.update_transaction_with_tags(v_tx_both, jsonb_build_object('asset_id', v_livret_id), ARRAY[v_tag_id]);
  IF v_updated.asset_id IS DISTINCT FROM v_livret_id THEN
    RAISE EXCEPTION 'FAIL: setting asset_id in update_transaction_with_tags failed, got %', v_updated.asset_id;
  END IF;

  SELECT * INTO v_updated
  FROM public.update_transaction_with_tags(v_tx_both, '{"asset_id":null}'::jsonb, ARRAY[]::uuid[]);
  IF v_updated.asset_id IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: clearing asset_id in update_transaction_with_tags failed, got %', v_updated.asset_id;
  END IF;

  PERFORM public.test_expect_refusal(format(
    $f$SELECT * FROM public.update_transaction_with_tags(%L, jsonb_build_object('asset_id', %L), ARRAY[]::uuid[])$f$,
    v_tx_both, v_other_asset_id), 'Asset access denied');

  -- ---------- 4b. Postpone (same UPDATE as the repository) keeps asset_id ----------
  INSERT INTO public.monthly_budget (id, user_id, template_id, month, year, description)
  VALUES (v_next_budget_id, v_owner_id, v_template_id, 1, 2027, 'Janvier');
  INSERT INTO public.transaction (id, budget_id, name, amount, kind, account_id, asset_id)
  VALUES (v_tx_postponed, v_budget_id, 'Versement reporté', 'c', 'saving', v_compte_id, v_pilier_id);

  UPDATE public.transaction
  SET budget_id = v_next_budget_id, transaction_date = '2027-01-08 10:00+00'
  WHERE id = v_tx_postponed AND budget_line_id IS NULL AND checked_at IS NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.transaction
    WHERE id = v_tx_postponed
      AND budget_id = v_next_budget_id
      AND account_id = v_compte_id
      AND asset_id = v_pilier_id
  ) THEN
    RAISE EXCEPTION 'FAIL: postponing a free movement must keep its account_id and asset_id';
  END IF;

  -- ---------- 5. carry_account_to_freed_transactions carries account_id AND asset_id ----------
  INSERT INTO public.budget_line (id, budget_id, name, amount, kind, recurrence, account_id, asset_id)
  VALUES
    (v_both_line_id, v_budget_id, 'Épargne 3a', 'c', 'saving', 'one_off', v_compte_id, v_pilier_id),
    (v_asset_only_line_id, v_budget_id, 'Épargne seule', 'c', 'saving', 'one_off', NULL, v_pilier_id);
  INSERT INTO public.transaction (id, budget_id, budget_line_id, name, amount, kind, checked_at)
  VALUES
    (v_freed_both_tx, v_budget_id, v_both_line_id, 'Réel 1', 'c', 'saving', v_after),
    (v_freed_asset_only_tx, v_budget_id, v_asset_only_line_id, 'Réel 2', 'c', 'saving', v_after);

  DELETE FROM public.budget_line WHERE id IN (v_both_line_id, v_asset_only_line_id);

  IF NOT EXISTS (
    SELECT 1 FROM public.transaction
    WHERE id = v_freed_both_tx
      AND budget_line_id IS NULL
      AND account_id = v_compte_id
      AND asset_id = v_pilier_id
  ) THEN
    RAISE EXCEPTION 'FAIL: freed transaction from prévision with both links must inherit account_id and asset_id';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.transaction
    WHERE id = v_freed_asset_only_tx
      AND budget_line_id IS NULL
      AND account_id IS NULL
      AND asset_id = v_pilier_id
  ) THEN
    RAISE EXCEPTION 'FAIL: freed transaction from asset-only prévision must inherit asset_id';
  END IF;

  -- ---------- 6. Deleting an asset nulls transaction.asset_id and keeps the row ----------
  DELETE FROM public.asset WHERE id = v_pilier_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.transaction WHERE id = v_tx_asset_only AND asset_id IS NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: deleting asset must null transaction.asset_id and keep the row';
  END IF;

  RAISE NOTICE 'TRANSACTION ASSET LINK: OWNER ASSERTIONS PASSED';
END $$;

RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.enforce_asset_line_link()')
      AND p.prosecdef
      AND 'search_path=""' = ANY(p.proconfig)
  ) THEN
    RAISE EXCEPTION 'FAIL: enforce_asset_line_link must stay hardened SECURITY DEFINER';
  END IF;
  IF has_function_privilege('authenticated', 'public.enforce_asset_line_link()', 'EXECUTE')
    OR has_function_privilege('anon', 'public.enforce_asset_line_link()', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'FAIL: enforce_asset_line_link must not be callable by API roles';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.list_asset_movements_for(timestamptz,uuid)')
      AND NOT p.prosecdef
      AND 'search_path=""' = ANY(p.proconfig)
  ) THEN
    RAISE EXCEPTION 'FAIL: list_asset_movements_for must stay SECURITY INVOKER with empty search_path';
  END IF;

  RAISE NOTICE 'TRANSACTION ASSET LINK: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
