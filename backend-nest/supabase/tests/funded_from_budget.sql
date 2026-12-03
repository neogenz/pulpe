-- « Cet argent compte-t-il déjà dans ton budget ? » (PUL-393) and « Son argent
-- est sur » at creation (PUL-391): `create_asset_with_first_snapshot` with
-- `p_funding_budget_id` writes the account, its starting entry and a checked
-- one-off Dépense « Versée sur » it, checked 1 ms after the entry, and no
-- creation line; `p_holding_account_id` writes the link from its own argument.
-- The six and nine named arguments still resolve through the defaults.
--
-- Run from backend-nest/.
BEGIN;

SELECT set_config('test.owner_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_id', gen_random_uuid()::text, true);
SELECT set_config('test.courant_id', gen_random_uuid()::text, true);
SELECT set_config('test.pro_id', gen_random_uuid()::text, true);
SELECT set_config('test.budget_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_budget_id', gen_random_uuid()::text, true);

INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
VALUES
  (current_setting('test.owner_id')::uuid, 'funded-owner@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (current_setting('test.other_id')::uuid, 'funded-other@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

DO $$
DECLARE
  v_owner_id uuid := current_setting('test.owner_id')::uuid;
  v_other_id uuid := current_setting('test.other_id')::uuid;
  v_category uuid := gen_random_uuid();
  v_template uuid := gen_random_uuid();
  v_other_template uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.asset_category (id, user_id, name)
  VALUES (v_category, v_owner_id, 'Comptes');
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction)
  VALUES
    (current_setting('test.courant_id')::uuid, v_owner_id, v_category, 'Compte courant', 'CHF', 'own'),
    (current_setting('test.pro_id')::uuid, v_owner_id, v_category, 'Compte pro', 'CHF', 'own');
  INSERT INTO public.template (id, user_id, name)
  VALUES (v_template, v_owner_id, 'Mois'), (v_other_template, v_other_id, 'Mois');
  INSERT INTO public.monthly_budget (id, user_id, template_id, month, year, description)
  VALUES
    (current_setting('test.budget_id')::uuid, v_owner_id, v_template, 11, 2026, ''),
    (current_setting('test.other_budget_id')::uuid, v_other_id, v_other_template, 11, 2026, '');
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner_id'))::text,
  true
);

DO $$
DECLARE
  v_courant uuid := current_setting('test.courant_id')::uuid;
  v_pro uuid := current_setting('test.pro_id')::uuid;
  v_budget uuid := current_setting('test.budget_id')::uuid;
  v_category uuid := (SELECT id FROM public.asset_category LIMIT 1);
  v_martin public.asset;
  v_asset public.asset;
  v_snapshot public.asset_snapshot;
  v_line public.budget_line;
  v_state text;
BEGIN
  -- ---------- « Oui »: a checked Dépense instead of the creation line ----------
  v_martin := public.create_asset_with_first_snapshot(
    p_category_id => v_category,
    p_name => 'Chantier Martin',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => false,
    p_value => 'zero-ciphertext',
    p_separated_from_budget => true,
    p_funded_from_asset_id => v_courant,
    p_funded_amount => 'funded-ciphertext',
    p_holding_account_id => v_pro,
    p_funding_budget_id => v_budget
  );
  SELECT * INTO v_snapshot FROM public.asset_snapshot WHERE asset_id = v_martin.id;
  SELECT * INTO v_line FROM public.budget_line WHERE asset_id = v_martin.id;
  IF (SELECT count(*) FROM public.budget_line WHERE asset_id = v_martin.id) <> 1
    OR v_line.budget_id IS DISTINCT FROM v_budget
    OR v_line.name IS DISTINCT FROM 'Chantier Martin'
    OR v_line.kind IS DISTINCT FROM 'expense'
    OR v_line.recurrence IS DISTINCT FROM 'one_off'
    OR v_line.amount IS DISTINCT FROM 'funded-ciphertext'
    OR v_line.account_id IS DISTINCT FROM v_courant
    OR v_snapshot.value IS DISTINCT FROM 'zero-ciphertext'
  THEN
    RAISE EXCEPTION 'FAIL: « Oui » writes one Dépense « Versée sur » the new account from its source';
  END IF;
  IF v_line.checked_at IS NULL OR v_line.checked_at <= v_snapshot.recorded_at THEN
    RAISE EXCEPTION 'FAIL: the Dépense must be checked strictly after the starting entry';
  END IF;
  IF EXISTS (SELECT 1 FROM public.asset_transfer) THEN
    RAISE EXCEPTION 'FAIL: « Oui » must write no creation line';
  END IF;
  IF v_martin.holding_account_id IS DISTINCT FROM v_pro THEN
    RAISE EXCEPTION 'FAIL: the holding account comes from its own argument, never the source';
  END IF;

  -- ---------- Budget funding without a source account ----------
  v_state := NULL;
  BEGIN
    PERFORM public.create_asset_with_first_snapshot(
      p_category_id => v_category,
      p_name => 'Chantier Seul',
      p_currency => 'CHF',
      p_direction => 'own',
      p_in_pulpe => false,
      p_value => 'zero-ciphertext',
      p_separated_from_budget => true,
      p_funding_budget_id => v_budget
    );
  EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE;
  END;
  IF v_state IS DISTINCT FROM '22023'
    OR EXISTS (SELECT 1 FROM public.asset WHERE name = 'Chantier Seul')
  THEN
    RAISE EXCEPTION 'FAIL: budget funding without a source must be refused with 22023 (%)', v_state;
  END IF;

  -- ---------- Another user's budget: refused, nothing written ----------
  -- The account-link trigger (`Account access denied`, P0001) fires before
  -- the RLS check (42501): either one keeps the line out.
  v_state := NULL;
  BEGIN
    PERFORM public.create_asset_with_first_snapshot(
      p_category_id => v_category,
      p_name => 'Chantier Pirate',
      p_currency => 'CHF',
      p_direction => 'own',
      p_in_pulpe => false,
      p_value => 'zero-ciphertext',
      p_separated_from_budget => true,
      p_funded_from_asset_id => v_courant,
      p_funded_amount => 'pirate-ciphertext',
      p_funding_budget_id => current_setting('test.other_budget_id')::uuid
    );
  EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE;
  END;
  IF v_state IS NULL OR v_state NOT IN ('P0001', '42501')
    OR EXISTS (SELECT 1 FROM public.asset WHERE name = 'Chantier Pirate')
  THEN
    RAISE EXCEPTION 'FAIL: another user''s budget must be refused (%)', v_state;
  END IF;

  -- ---------- A holding account on a budget account stays empty ----------
  v_asset := public.create_asset_with_first_snapshot(
    p_category_id => v_category,
    p_name => 'Revolut',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => false,
    p_value => 'revolut-ciphertext',
    p_holding_account_id => v_pro
  );
  IF v_asset.holding_account_id IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: an account of the budget must hold no link';
  END IF;

  -- ---------- The v0.67.0 six and the branch's nine named arguments ----------
  v_asset := public.create_asset_with_first_snapshot(
    p_category_id => v_category,
    p_name => 'Livret',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => false,
    p_value => 'livret-ciphertext'
  );
  IF v_asset.separated_from_budget OR v_asset.holding_account_id IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: six arguments must create a plain budget account';
  END IF;
  v_asset := public.create_asset_with_first_snapshot(
    p_category_id => v_category,
    p_name => 'Chantier Lyon',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => false,
    p_value => 'zero-ciphertext',
    p_separated_from_budget => true,
    p_funded_from_asset_id => v_courant,
    p_funded_amount => 'lyon-ciphertext'
  );
  IF (SELECT count(*) FROM public.asset_transfer WHERE to_asset_id = v_asset.id AND is_creation) <> 1
    OR EXISTS (SELECT 1 FROM public.budget_line WHERE asset_id = v_asset.id)
    OR v_asset.holding_account_id IS NOT NULL
  THEN
    RAISE EXCEPTION 'FAIL: nine arguments must keep the creation line and write no Dépense';
  END IF;
END $$;

RESET ROLE;

DO $$
BEGIN
  IF to_regprocedure(
    'public.create_asset_with_first_snapshot(uuid,text,text,text,boolean,text,boolean,uuid,text)'
  ) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: the nine-parameter creation must be gone, or calls are ambiguous';
  END IF;
  IF NOT has_function_privilege(
    'authenticated',
    'public.create_asset_with_first_snapshot(uuid,text,text,text,boolean,text,boolean,uuid,text,uuid,uuid)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.create_asset_with_first_snapshot(uuid,text,text,text,boolean,text,boolean,uuid,text,uuid,uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'FAIL: asset creation must stay open to authenticated only';
  END IF;

  RAISE NOTICE 'FUNDED FROM BUDGET: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
