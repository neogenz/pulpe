-- « Son argent est sur » (PUL-391): `asset.holding_account_id` names one of the
-- same user's accounts, never itself; the database clears it when the holder
-- is deleted, when the holder leaves the budget, and when the held account
-- comes back into the budget; archiving keeps it. Nothing is linked by default.
--
-- Run from backend-nest/.
BEGIN;

-- Decision E: the migration links nothing, so the seed holds no link.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.asset WHERE holding_account_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL: no account may hold a link right after the migration';
  END IF;
END $$;

SELECT set_config('test.owner_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_id', gen_random_uuid()::text, true);
SELECT set_config('test.other_asset_id', gen_random_uuid()::text, true);

INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
VALUES
  (current_setting('test.owner_id')::uuid, 'holding-owner@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (current_setting('test.other_id')::uuid, 'holding-other@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

DO $$
DECLARE
  v_owner_id uuid := current_setting('test.owner_id')::uuid;
  v_other_id uuid := current_setting('test.other_id')::uuid;
  v_owner_category uuid := gen_random_uuid();
  v_other_category uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.asset_category (id, user_id, name)
  VALUES (v_owner_category, v_owner_id, 'Comptes'), (v_other_category, v_other_id, 'Comptes');
  INSERT INTO public.asset (user_id, category_id, name, currency, direction, separated_from_budget)
  VALUES
    (v_owner_id, v_owner_category, 'Compte pro', 'CHF', 'own', false),
    (v_owner_id, v_owner_category, 'Revolut', 'CHF', 'own', false),
    (v_owner_id, v_owner_category, 'Chantier Dupont', 'CHF', 'own', true),
    (v_owner_id, v_owner_category, 'Compte commun', 'CHF', 'own', true);
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction)
  VALUES (current_setting('test.other_asset_id')::uuid, v_other_id, v_other_category,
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
  v_pro uuid := (SELECT id FROM public.asset WHERE name = 'Compte pro');
  v_revolut uuid := (SELECT id FROM public.asset WHERE name = 'Revolut');
  v_chantier uuid := (SELECT id FROM public.asset WHERE name = 'Chantier Dupont');
  v_commun uuid := (SELECT id FROM public.asset WHERE name = 'Compte commun');
  v_other_asset_id uuid := current_setting('test.other_asset_id')::uuid;
  v_state text;
BEGIN
  -- ---------- Chantier Dupont's money is on Compte pro ----------
  UPDATE public.asset SET holding_account_id = v_pro WHERE id = v_chantier;
  IF NOT FOUND
    OR (SELECT holding_account_id FROM public.asset WHERE id = v_chantier) IS DISTINCT FROM v_pro
  THEN
    RAISE EXCEPTION 'FAIL: the owner must link a separated account to a budget account';
  END IF;

  -- ---------- Another user's account: refused by the composite key ----------
  v_state := NULL;
  BEGIN
    UPDATE public.asset SET holding_account_id = v_other_asset_id WHERE id = v_commun;
  EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE;
  END;
  IF v_state IS DISTINCT FROM '23503' THEN
    RAISE EXCEPTION 'FAIL: another user''s account must be refused with 23503 (%)', v_state;
  END IF;

  -- ---------- The account itself: refused by the CHECK ----------
  v_state := NULL;
  BEGIN
    UPDATE public.asset SET holding_account_id = v_commun WHERE id = v_commun;
  EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE;
  END;
  IF v_state IS DISTINCT FROM '23514' THEN
    RAISE EXCEPTION 'FAIL: an account holding itself must be refused with 23514 (%)', v_state;
  END IF;

  -- ---------- Archiving either account keeps the link ----------
  UPDATE public.asset SET archived_at = now() WHERE id IN (v_pro, v_chantier);
  IF (SELECT holding_account_id FROM public.asset WHERE id = v_chantier) IS DISTINCT FROM v_pro THEN
    RAISE EXCEPTION 'FAIL: archiving must keep the link';
  END IF;
  UPDATE public.asset SET archived_at = NULL WHERE id IN (v_pro, v_chantier);

  -- ---------- A direct write on a budget account stays empty ----------
  UPDATE public.asset SET holding_account_id = v_pro WHERE id = v_revolut;
  IF (SELECT holding_account_id FROM public.asset WHERE id = v_revolut) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: a budget account must hold no link';
  END IF;

  -- ---------- The holder leaves the budget: the link is cleared ----------
  UPDATE public.asset SET holding_account_id = v_revolut WHERE id = v_commun;
  UPDATE public.asset SET separated_from_budget = true WHERE id = v_pro;
  IF (SELECT holding_account_id FROM public.asset WHERE id = v_chantier) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: a holder that leaves the budget must release its accounts';
  END IF;
  IF (SELECT holding_account_id FROM public.asset WHERE id = v_commun) IS DISTINCT FROM v_revolut THEN
    RAISE EXCEPTION 'FAIL: another holder''s link must be kept';
  END IF;
  UPDATE public.asset SET separated_from_budget = false WHERE id = v_pro;

  -- ---------- The held account comes back: cleared, not restored ----------
  UPDATE public.asset SET holding_account_id = v_pro WHERE id = v_chantier;
  UPDATE public.asset SET separated_from_budget = false WHERE id = v_chantier;
  IF (SELECT holding_account_id FROM public.asset WHERE id = v_chantier) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: an account back in the budget must hold no link';
  END IF;
  UPDATE public.asset SET separated_from_budget = true WHERE id = v_chantier;
  IF (SELECT holding_account_id FROM public.asset WHERE id = v_chantier) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: separating it again must not restore the link';
  END IF;

  -- ---------- The holder is deleted: the link becomes null ----------
  DELETE FROM public.asset WHERE id = v_revolut;
  IF (SELECT holding_account_id FROM public.asset WHERE id = v_commun) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: deleting the holder must empty the link';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.asset WHERE id = v_commun) THEN
    RAISE EXCEPTION 'FAIL: deleting the holder must keep the held account';
  END IF;
END $$;

RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'asset'
      AND column_name = 'holding_account_id' AND is_nullable = 'YES'
  ) THEN
    RAISE EXCEPTION 'FAIL: asset.holding_account_id must exist and be nullable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.asset'::regclass AND conname = 'asset_holding_account_fkey'
      AND contype = 'f' AND confdeltype = 'n'
      AND array_length(conkey, 1) = 2
  ) THEN
    RAISE EXCEPTION 'FAIL: the composite key must empty the link on delete';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.asset'::regclass AND conname = 'asset_holding_account_not_self'
      AND contype = 'c'
  ) THEN
    RAISE EXCEPTION 'FAIL: the CHECK against holding itself must exist';
  END IF;
  IF (
    SELECT count(*) FROM pg_trigger
    WHERE tgrelid = 'public.asset'::regclass AND NOT tgisinternal
      AND tgname IN ('clear_holding_account_in_budget', 'release_held_accounts')
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: both clearing triggers must exist';
  END IF;
  IF has_function_privilege('authenticated', 'public.clear_holding_account_in_budget()', 'EXECUTE')
    OR has_function_privilege('anon', 'public.clear_holding_account_in_budget()', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.release_held_accounts()', 'EXECUTE')
    OR has_function_privilege('anon', 'public.release_held_accounts()', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'FAIL: the trigger functions must stay closed to API roles';
  END IF;
  IF has_column_privilege('anon', 'public.asset', 'holding_account_id', 'SELECT')
    OR has_column_privilege('anon', 'public.asset', 'holding_account_id', 'UPDATE')
  THEN
    RAISE EXCEPTION 'FAIL: anon must have no right on the link';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.asset', 'holding_account_id', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: the owner must be able to write the link';
  END IF;
  IF (SELECT holding_account_id FROM public.asset
      WHERE id = current_setting('test.other_asset_id')::uuid) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: another user''s account must be untouched';
  END IF;

  RAISE NOTICE 'HOLDING ACCOUNT: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
