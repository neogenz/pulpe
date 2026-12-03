-- Séparer un compte de mon budget (PUL-389): the flag defaults to false,
-- `create_asset_with_first_snapshot` still answers the six named arguments the
-- v0.67.0 API sends and writes the flag from the seventh, separating the
-- default account clears the setting, and another user's flag stays out of
-- reach. PUL-391 CA1: a separated account is never followed by the comparison,
-- whatever the write. PUL-393 CA11: the two funding arguments write the
-- account, its starting entry and its creation line at one instant, or nothing.
--
-- Run from backend-nest/ (the \ir path is relative to this file).
BEGIN;

SELECT set_config('test.owner_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_asset_id', gen_random_uuid()::text, true);
SELECT set_config('test.existing_id', gen_random_uuid()::text, true);

INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
VALUES
  (current_setting('test.owner_id')::uuid, 'separated-owner@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (current_setting('test.other_id')::uuid, 'separated-other@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

-- An account written without the column, as every account before the
-- migration, and another user's account.
DO $$
DECLARE
  v_owner_id uuid := current_setting('test.owner_id')::uuid;
  v_other_id uuid := current_setting('test.other_id')::uuid;
  v_owner_category uuid := gen_random_uuid();
  v_other_category uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.asset_category (id, user_id, name)
  VALUES (v_owner_category, v_owner_id, 'Comptes'), (v_other_category, v_other_id, 'Comptes');
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction)
  VALUES
    (current_setting('test.existing_id')::uuid, v_owner_id, v_owner_category,
     'Compte courant', 'CHF', 'own'),
    (current_setting('test.other_asset_id')::uuid, v_other_id, v_other_category,
     'Compte', 'CHF', 'own');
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
  v_compte_id uuid := current_setting('test.existing_id')::uuid;
  v_category_id uuid;
  v_revolut public.asset;
  v_chantier public.asset;
  v_pro public.asset;
  v_lyon public.asset;
  v_martin public.asset;
  v_snapshot public.asset_snapshot;
  v_transfer public.asset_transfer;
  v_state text;
BEGIN
  SELECT id INTO v_category_id FROM public.asset_category WHERE user_id = v_owner_id;

  -- ---------- CA2: an existing account stays in the budget ----------
  IF (SELECT separated_from_budget FROM public.asset WHERE id = v_compte_id) THEN
    RAISE EXCEPTION 'FAIL: CA2 an existing account must count in the budget';
  END IF;

  -- ---------- The v0.67.0 call: six named arguments ----------
  v_revolut := public.create_asset_with_first_snapshot(
    p_category_id => v_category_id,
    p_name => 'Revolut',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => false,
    p_value => 'revolut-ciphertext'
  );
  IF v_revolut.separated_from_budget THEN
    RAISE EXCEPTION 'FAIL: six arguments must create an account in the budget';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.asset_snapshot
    WHERE asset_id = v_revolut.id AND value = 'revolut-ciphertext'
  ) THEN
    RAISE EXCEPTION 'FAIL: six arguments must still write the first value';
  END IF;

  -- ---------- The seventh argument writes the flag ----------
  v_chantier := public.create_asset_with_first_snapshot(
    p_category_id => v_category_id,
    p_name => 'Chantier Dupont',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => false,
    p_value => 'chantier-ciphertext',
    p_separated_from_budget => true
  );
  IF NOT v_chantier.separated_from_budget THEN
    RAISE EXCEPTION 'FAIL: the seventh argument must create a separated account';
  END IF;

  IF EXISTS (SELECT 1 FROM public.asset_transfer) THEN
    RAISE EXCEPTION 'FAIL: six or seven arguments must write no transfer';
  END IF;

  -- ---------- PUL-393 CA11: a funded creation ----------
  v_martin := public.create_asset_with_first_snapshot(
    p_category_id => v_category_id,
    p_name => 'Chantier Martin',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => false,
    p_value => 'zero-ciphertext',
    p_separated_from_budget => true,
    p_funded_from_asset_id => v_compte_id,
    p_funded_amount => 'funded-ciphertext'
  );
  SELECT * INTO v_snapshot FROM public.asset_snapshot WHERE asset_id = v_martin.id;
  SELECT * INTO v_transfer FROM public.asset_transfer;
  IF (SELECT count(*) FROM public.asset_snapshot WHERE asset_id = v_martin.id) <> 1
    OR v_snapshot.value IS DISTINCT FROM 'zero-ciphertext'
    OR (SELECT count(*) FROM public.asset_transfer) <> 1
    OR v_transfer.user_id IS DISTINCT FROM v_owner_id
    OR v_transfer.from_asset_id IS DISTINCT FROM v_compte_id
    OR v_transfer.to_asset_id IS DISTINCT FROM v_martin.id
    OR v_transfer.amount IS DISTINCT FROM 'funded-ciphertext'
    OR NOT v_transfer.is_creation
  THEN
    RAISE EXCEPTION 'FAIL: CA11 a funded creation writes one entry and one creation line';
  END IF;
  IF v_transfer.transferred_at IS DISTINCT FROM v_snapshot.recorded_at THEN
    RAISE EXCEPTION 'FAIL: CA11 the creation line and the starting entry share their instant';
  END IF;

  -- Funded from another user's account: the transfer is refused and the
  -- account and its entry go with it.
  BEGIN
    PERFORM public.create_asset_with_first_snapshot(
      p_category_id => v_category_id,
      p_name => 'Chantier Pirate',
      p_currency => 'CHF',
      p_direction => 'own',
      p_in_pulpe => false,
      p_value => 'zero-ciphertext',
      p_separated_from_budget => true,
      p_funded_from_asset_id => v_other_asset_id,
      p_funded_amount => 'pirate-ciphertext'
    );
    RAISE EXCEPTION 'FAIL: CA11 funding from another user''s account must be refused';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM public.asset WHERE name = 'Chantier Pirate')
    OR (SELECT count(*) FROM public.asset_transfer) <> 1
  THEN
    RAISE EXCEPTION 'FAIL: CA11 a refused funding must write nothing';
  END IF;

  -- Funding needs both the account and the amount.
  FOR i IN 1..2 LOOP
    v_state := NULL;
    BEGIN
      PERFORM public.create_asset_with_first_snapshot(
        p_category_id => v_category_id,
        p_name => 'Chantier Seul',
        p_currency => 'CHF',
        p_direction => 'own',
        p_in_pulpe => false,
        p_value => 'zero-ciphertext',
        p_separated_from_budget => true,
        p_funded_from_asset_id => CASE WHEN i = 1 THEN v_compte_id END,
        p_funded_amount => CASE WHEN i = 2 THEN 'funded-ciphertext' END
      );
    EXCEPTION WHEN OTHERS THEN
      v_state := SQLSTATE;
    END;
    IF v_state IS DISTINCT FROM '22023'
      OR EXISTS (SELECT 1 FROM public.asset WHERE name = 'Chantier Seul')
    THEN
      RAISE EXCEPTION 'FAIL: CA11 funding with one argument must be refused (%)', v_state;
    END IF;
  END LOOP;

  -- ---------- CA6: separating the default account clears the setting ----------
  INSERT INTO public.user_default_account (user_id, asset_id)
  VALUES (v_owner_id, v_revolut.id);
  UPDATE public.asset SET separated_from_budget = true WHERE id = v_revolut.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FAIL: the owner must change the setting of their account';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_default_account) THEN
    RAISE EXCEPTION 'FAIL: CA6 separating the default account must clear the setting';
  END IF;

  -- ---------- Separating another account keeps the default ----------
  INSERT INTO public.user_default_account (user_id, asset_id)
  VALUES (v_owner_id, v_compte_id);
  UPDATE public.asset SET separated_from_budget = false WHERE id = v_chantier.id;
  UPDATE public.asset SET separated_from_budget = true WHERE id = v_chantier.id;
  IF NOT EXISTS (SELECT 1 FROM public.user_default_account WHERE asset_id = v_compte_id) THEN
    RAISE EXCEPTION 'FAIL: separating another account must keep the default account';
  END IF;

  -- ---------- Back in the budget: the setting is not restored ----------
  UPDATE public.asset SET separated_from_budget = false WHERE id = v_revolut.id;
  IF NOT EXISTS (SELECT 1 FROM public.user_default_account WHERE asset_id = v_compte_id) THEN
    RAISE EXCEPTION 'FAIL: bringing Revolut back must not touch the default account';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_default_account WHERE asset_id = v_revolut.id) THEN
    RAISE EXCEPTION 'FAIL: bringing Revolut back must not restore it as default account';
  END IF;

  -- ---------- PUL-391 CA1: a separated account is never followed ----------
  v_pro := public.create_asset_with_first_snapshot(
    p_category_id => v_category_id,
    p_name => 'Compte pro',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => true,
    p_value => 'pro-ciphertext'
  );
  v_lyon := public.create_asset_with_first_snapshot(
    p_category_id => v_category_id,
    p_name => 'Chantier Lyon',
    p_currency => 'CHF',
    p_direction => 'own',
    p_in_pulpe => true,
    p_value => 'lyon-ciphertext',
    p_separated_from_budget => true
  );
  IF v_lyon.in_pulpe THEN
    RAISE EXCEPTION 'FAIL: CA1 an account created separated must not be followed';
  END IF;

  UPDATE public.asset SET separated_from_budget = true WHERE id = v_pro.id;
  IF (SELECT in_pulpe FROM public.asset WHERE id = v_pro.id) THEN
    RAISE EXCEPTION 'FAIL: CA1 separating a followed account must stop following it';
  END IF;
  UPDATE public.asset SET separated_from_budget = false WHERE id = v_pro.id;
  IF (SELECT in_pulpe FROM public.asset WHERE id = v_pro.id) THEN
    RAISE EXCEPTION 'FAIL: CA1 bringing an account back must not follow it';
  END IF;

  -- A direct write, outside the API, succeeds and leaves it unfollowed.
  UPDATE public.asset SET in_pulpe = true WHERE id = v_lyon.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FAIL: a direct write on a separated account must not be refused';
  END IF;
  IF (SELECT in_pulpe FROM public.asset WHERE id = v_lyon.id) THEN
    RAISE EXCEPTION 'FAIL: CA1 a direct write must leave a separated account unfollowed';
  END IF;

  UPDATE public.asset SET in_pulpe = true WHERE id = v_pro.id;
  UPDATE public.asset SET name = 'Compte pro', separated_from_budget = false WHERE id = v_pro.id;
  IF NOT (SELECT in_pulpe FROM public.asset WHERE id = v_pro.id) THEN
    RAISE EXCEPTION 'FAIL: an account of the budget must stay followed';
  END IF;

  -- ---------- RLS: another user's flag is neither read nor changed ----------
  IF EXISTS (SELECT 1 FROM public.asset WHERE id = v_other_asset_id) THEN
    RAISE EXCEPTION 'FAIL: another user''s account must be hidden';
  END IF;
  UPDATE public.asset SET separated_from_budget = true WHERE id = v_other_asset_id;
  IF FOUND THEN
    RAISE EXCEPTION 'FAIL: another user''s account must not be separated';
  END IF;
END $$;

RESET ROLE;

-- PUL-391 CA1, accounts separated and followed before the trigger existed:
-- replays the migration's one-time UPDATE on such a row.
ALTER TABLE public.asset DISABLE TRIGGER stop_following_separated_account;
INSERT INTO public.asset (id, user_id, category_id, name, currency, direction, in_pulpe, separated_from_budget)
SELECT gen_random_uuid(), user_id, id, 'Ancien chantier', 'CHF', 'own', true, true
FROM public.asset_category
WHERE user_id = current_setting('test.owner_id')::uuid;
ALTER TABLE public.asset ENABLE TRIGGER stop_following_separated_account;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.asset
    WHERE name = 'Ancien chantier' AND in_pulpe
      AND user_id = current_setting('test.owner_id')::uuid
  ) THEN
    RAISE EXCEPTION 'FAIL: the old separated account must start followed';
  END IF;
END $$;

\ir ../migrations/20261202120000_stop_following_separated_accounts.sql

DO $$
BEGIN
  IF (SELECT in_pulpe FROM public.asset
      WHERE name = 'Ancien chantier' AND user_id = current_setting('test.owner_id')::uuid) THEN
    RAISE EXCEPTION 'FAIL: CA1 the migration must stop following an account separated before it';
  END IF;
END $$;

DO $$
BEGIN
  IF (SELECT separated_from_budget FROM public.asset
      WHERE id = current_setting('test.other_asset_id')::uuid) THEN
    RAISE EXCEPTION 'FAIL: another user''s flag must be untouched';
  END IF;
  IF to_regprocedure(
    'public.create_asset_with_first_snapshot(uuid,text,text,text,boolean,text,boolean)'
  ) IS NOT NULL OR to_regprocedure(
    'public.create_asset_with_first_snapshot(uuid,text,text,text,boolean,text,boolean,uuid,text)'
  ) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: the seven- and nine-parameter creations must be gone, or calls are ambiguous';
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

  RAISE NOTICE 'SEPARATED ACCOUNT: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
