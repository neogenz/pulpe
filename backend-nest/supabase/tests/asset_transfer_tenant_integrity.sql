-- Virements entre mes comptes (PUL-393): a transfer is the owner's alone, its
-- two accounts are the owner's through composite foreign keys and never the
-- same one, its amount is never blank, deleting one account keeps the line for
-- the other, and deleting the user removes it.
BEGIN;

SELECT set_config('test.owner_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_id', gen_random_uuid()::text, true);
SELECT set_config('test.compte_id', gen_random_uuid()::text, true);
SELECT set_config('test.revolut_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_asset_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_transfer_id', gen_random_uuid()::text, true);
SELECT set_config('test.transfer_id', gen_random_uuid()::text, true);

INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
VALUES
  (current_setting('test.owner_id')::uuid, 'transfer-owner@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (current_setting('test.other_id')::uuid, 'transfer-other@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

DO $$
DECLARE
  v_owner_id uuid := current_setting('test.owner_id')::uuid;
  v_other_id uuid := current_setting('test.other_id')::uuid;
  v_owner_category uuid := gen_random_uuid();
  v_other_category uuid := gen_random_uuid();
  v_other_savings uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.asset_category (id, user_id, name)
  VALUES (v_owner_category, v_owner_id, 'Comptes'), (v_other_category, v_other_id, 'Comptes');
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction)
  VALUES
    (current_setting('test.compte_id')::uuid, v_owner_id, v_owner_category,
     'Compte courant', 'CHF', 'own'),
    (current_setting('test.revolut_id')::uuid, v_owner_id, v_owner_category,
     'Revolut', 'CHF', 'own'),
    (current_setting('test.other_asset_id')::uuid, v_other_id, v_other_category,
     'Compte', 'CHF', 'own'),
    (v_other_savings, v_other_id, v_other_category, 'Épargne', 'CHF', 'own');
  INSERT INTO public.asset_transfer (id, user_id, from_asset_id, to_asset_id, amount)
  VALUES (
    current_setting('test.other_transfer_id')::uuid, v_other_id,
    current_setting('test.other_asset_id')::uuid, v_other_savings, 'other-ciphertext'
  );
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
  v_other_id uuid := current_setting('test.other_id')::uuid;
  v_compte_id uuid := current_setting('test.compte_id')::uuid;
  v_revolut_id uuid := current_setting('test.revolut_id')::uuid;
  v_other_asset_id uuid := current_setting('test.other_asset_id')::uuid;
  v_other_transfer_id uuid := current_setting('test.other_transfer_id')::uuid;
  v_transfer_id uuid := current_setting('test.transfer_id')::uuid;
  v_count integer;
  v_transfer public.asset_transfer;
BEGIN
  -- The owner writes and reads their transfer, and sees none of the other's.
  INSERT INTO public.asset_transfer (id, user_id, from_asset_id, to_asset_id, amount)
  VALUES (v_transfer_id, v_owner_id, v_compte_id, v_revolut_id, '600-ciphertext');
  SELECT * INTO v_transfer FROM public.asset_transfer WHERE id = v_transfer_id;
  IF v_transfer.is_creation OR v_transfer.transferred_at IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'FAIL: a transfer defaults to a plain line dated now';
  END IF;
  SELECT count(*) INTO v_count FROM public.asset_transfer;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: owner must see exactly their own transfer, saw %', v_count;
  END IF;

  UPDATE public.asset_transfer
  SET amount = '700-ciphertext', transferred_at = '2026-11-10T23:00:00Z',
      from_asset_id = v_revolut_id, to_asset_id = v_compte_id
  WHERE id = v_transfer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: the owner must edit their transfer'; END IF;
  UPDATE public.asset_transfer
  SET from_asset_id = v_compte_id, to_asset_id = v_revolut_id
  WHERE id = v_transfer_id;

  -- The owner and the creation flag are fixed at insert: only the columns the
  -- API edits are writable.
  BEGIN
    UPDATE public.asset_transfer SET user_id = v_owner_id WHERE id = v_transfer_id;
    RAISE EXCEPTION 'FAIL: changing the owner must be refused';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.asset_transfer SET is_creation = true WHERE id = v_transfer_id;
    RAISE EXCEPTION 'FAIL: changing the creation flag must be refused';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Another user's transfer is invisible to UPDATE and DELETE.
  UPDATE public.asset_transfer SET amount = 'pirate' WHERE id = v_other_transfer_id;
  IF FOUND THEN RAISE EXCEPTION 'FAIL: foreign transfer update must be hidden by RLS'; END IF;
  DELETE FROM public.asset_transfer WHERE id = v_other_transfer_id;
  IF FOUND THEN RAISE EXCEPTION 'FAIL: foreign transfer delete must be hidden by RLS'; END IF;

  -- A row stamped with another user's id is refused by RLS.
  BEGIN
    INSERT INTO public.asset_transfer (user_id, from_asset_id, to_asset_id, amount)
    VALUES (v_other_id, NULL, NULL, 'intrus');
    RAISE EXCEPTION 'FAIL: foreign transfer insert must be rejected';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Own user_id but another user's account on either end: the composite
  -- foreign key refuses, on insert and on update.
  BEGIN
    INSERT INTO public.asset_transfer (user_id, from_asset_id, to_asset_id, amount)
    VALUES (v_owner_id, v_other_asset_id, v_revolut_id, 'pont');
    RAISE EXCEPTION 'FAIL: a transfer from another user''s account must be rejected';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.asset_transfer (user_id, from_asset_id, to_asset_id, amount)
    VALUES (v_owner_id, v_compte_id, v_other_asset_id, 'pont');
    RAISE EXCEPTION 'FAIL: a transfer to another user''s account must be rejected';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.asset_transfer SET to_asset_id = v_other_asset_id WHERE id = v_transfer_id;
    RAISE EXCEPTION 'FAIL: moving a transfer onto another user''s account must be rejected';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  -- The same account twice, and a blank or missing amount.
  BEGIN
    INSERT INTO public.asset_transfer (user_id, from_asset_id, to_asset_id, amount)
    VALUES (v_owner_id, v_compte_id, v_compte_id, 'boucle');
    RAISE EXCEPTION 'FAIL: a transfer to its own account must be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.asset_transfer SET amount = ' ' WHERE id = v_transfer_id;
    RAISE EXCEPTION 'FAIL: a blank amount must be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.asset_transfer (user_id, from_asset_id, to_asset_id)
    VALUES (v_owner_id, v_compte_id, v_revolut_id);
    RAISE EXCEPTION 'FAIL: a transfer without amount must be rejected';
  EXCEPTION WHEN not_null_violation THEN NULL;
  END;

  -- Deleting one account keeps the line for the other; deleting both leaves a
  -- line with no account, still the owner's.
  DELETE FROM public.asset WHERE id = v_compte_id;
  SELECT * INTO v_transfer FROM public.asset_transfer WHERE id = v_transfer_id;
  IF v_transfer.from_asset_id IS NOT NULL
    OR v_transfer.to_asset_id IS DISTINCT FROM v_revolut_id
    OR v_transfer.user_id IS DISTINCT FROM v_owner_id
    OR v_transfer.amount IS DISTINCT FROM '700-ciphertext'
  THEN
    RAISE EXCEPTION 'FAIL: deleting « De » must empty only its side';
  END IF;
  DELETE FROM public.asset WHERE id = v_revolut_id;
  SELECT * INTO v_transfer FROM public.asset_transfer WHERE id = v_transfer_id;
  IF v_transfer.id IS NULL OR v_transfer.to_asset_id IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: deleting « Vers » too must keep the line with two empty sides';
  END IF;

  DELETE FROM public.asset_transfer WHERE id = v_transfer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: the owner must delete their transfer'; END IF;

  -- anon holds no privilege; authenticated reads and writes; service_role
  -- reads every row for the rekey payload.
  IF has_table_privilege('anon', 'public.asset_transfer', 'SELECT')
    OR has_table_privilege('anon', 'public.asset_transfer', 'INSERT')
    OR has_table_privilege('anon', 'public.asset_transfer', 'UPDATE')
    OR has_table_privilege('anon', 'public.asset_transfer', 'DELETE')
  THEN
    RAISE EXCEPTION 'FAIL: anon must hold no privilege on transfers';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.asset_transfer', 'SELECT, INSERT, UPDATE, DELETE')
    OR NOT has_table_privilege('service_role', 'public.asset_transfer', 'SELECT')
  THEN
    RAISE EXCEPTION 'FAIL: authenticated must write transfers and service_role read them';
  END IF;

  RAISE NOTICE 'ASSET TRANSFER RLS AND FK: ALL ASSERTIONS PASSED';
END $$;

SET LOCAL ROLE anon;
DO $$
BEGIN
  PERFORM 1 FROM public.asset_transfer;
  RAISE EXCEPTION 'FAIL: anon must not read transfers';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

RESET ROLE;

-- Deleting the user removes their transfers, whatever their accounts.
DO $$
DECLARE
  v_owner_id uuid := current_setting('test.owner_id')::uuid;
  v_other_id uuid := current_setting('test.other_id')::uuid;
BEGIN
  INSERT INTO public.asset_transfer (user_id, from_asset_id, to_asset_id, amount)
  VALUES (v_owner_id, NULL, NULL, 'orphan-ciphertext');

  DELETE FROM auth.users WHERE id IN (v_owner_id, v_other_id);
  IF EXISTS (
    SELECT 1 FROM public.asset_transfer WHERE user_id IN (v_owner_id, v_other_id)
  ) THEN
    RAISE EXCEPTION 'FAIL: user deletion must remove their transfers';
  END IF;

  RAISE NOTICE 'ASSET TRANSFER USER CASCADE: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
