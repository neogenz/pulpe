-- PUL-391 CA11: at rollout, once, every template line and every unchecked
-- prévision without account takes its owner's default account. Runs the real
-- migration file on rows stored before it, twice: the second pass writes
-- nothing. A checked prévision, a movement, a row whose « Versée sur » is the
-- default account and the rows of a user without default keep no account.
--
-- Run from backend-nest/ (the \ir path is relative to this file).
BEGIN;

SELECT set_config('test.maya_id', gen_random_uuid()::text, true);
SELECT set_config('test.paul_id', gen_random_uuid()::text, true);
SELECT set_config('test.lea_id', gen_random_uuid()::text, true);
SELECT set_config('test.compte_pro_id', gen_random_uuid()::text, true);
SELECT set_config('test.revolut_id', gen_random_uuid()::text, true);
SELECT set_config('test.paul_compte_id', gen_random_uuid()::text, true);
SELECT set_config('test.goal_id', gen_random_uuid()::text, true);
SELECT set_config('test.loyer_tl_id', gen_random_uuid()::text, true);
SELECT set_config('test.versee_tl_id', gen_random_uuid()::text, true);
SELECT set_config('test.loyer_id', gen_random_uuid()::text, true);
SELECT set_config('test.courses_id', gen_random_uuid()::text, true);
SELECT set_config('test.courses_real_id', gen_random_uuid()::text, true);
SELECT set_config('test.vacances_id', gen_random_uuid()::text, true);
SELECT set_config('test.electricite_id', gen_random_uuid()::text, true);
SELECT set_config('test.assurance_id', gen_random_uuid()::text, true);
SELECT set_config('test.revolut_line_id', gen_random_uuid()::text, true);
SELECT set_config('test.versee_id', gen_random_uuid()::text, true);
SELECT set_config('test.imprevu_id', gen_random_uuid()::text, true);
SELECT set_config('test.paul_tl_id', gen_random_uuid()::text, true);
SELECT set_config('test.paul_line_id', gen_random_uuid()::text, true);
SELECT set_config('test.lea_tl_id', gen_random_uuid()::text, true);
SELECT set_config('test.lea_line_id', gen_random_uuid()::text, true);

INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
VALUES
  (current_setting('test.maya_id')::uuid, 'backfill-maya@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (current_setting('test.paul_id')::uuid, 'backfill-paul@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (current_setting('test.lea_id')::uuid, 'backfill-lea@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

-- The database as it was before the migration: Maya's default account is
-- Compte pro, last entered ten days ago; Paul has his own default; Léa none.
DO $$
DECLARE
  v_maya_id uuid := current_setting('test.maya_id')::uuid;
  v_paul_id uuid := current_setting('test.paul_id')::uuid;
  v_lea_id uuid := current_setting('test.lea_id')::uuid;
  v_compte_pro_id uuid := current_setting('test.compte_pro_id')::uuid;
  v_revolut_id uuid := current_setting('test.revolut_id')::uuid;
  v_paul_compte_id uuid := current_setting('test.paul_compte_id')::uuid;
  v_maya_category uuid := gen_random_uuid();
  v_paul_category uuid := gen_random_uuid();
  v_maya_template uuid := gen_random_uuid();
  v_paul_template uuid := gen_random_uuid();
  v_lea_template uuid := gen_random_uuid();
  v_novembre uuid := gen_random_uuid();
  v_octobre uuid := gen_random_uuid();
  v_paul_budget uuid := gen_random_uuid();
  v_lea_budget uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.asset_category (id, user_id, name)
  VALUES (v_maya_category, v_maya_id, 'Comptes'), (v_paul_category, v_paul_id, 'Comptes');
  INSERT INTO public.asset (id, user_id, category_id, name, currency, direction)
  VALUES
    (v_compte_pro_id, v_maya_id, v_maya_category, 'Compte pro', 'CHF', 'own'),
    (v_revolut_id, v_maya_id, v_maya_category, 'Revolut', 'CHF', 'own'),
    (v_paul_compte_id, v_paul_id, v_paul_category, 'Compte courant', 'CHF', 'own');
  INSERT INTO public.asset_snapshot (user_id, asset_id, value, recorded_at)
  VALUES (v_maya_id, v_compte_pro_id, 'ct-5000', now() - interval '10 days');
  INSERT INTO public.user_default_account (user_id, asset_id)
  VALUES (v_maya_id, v_compte_pro_id), (v_paul_id, v_paul_compte_id);
  INSERT INTO public.savings_goal (id, user_id, name, target_amount, start_date, target_date, status)
  VALUES (current_setting('test.goal_id')::uuid, v_maya_id, 'Vacances', 'ct-goal',
          '2026-01-01', '2035-12-31', 'ACTIVE');

  INSERT INTO public.template (id, user_id, name, description, is_default)
  VALUES
    (v_maya_template, v_maya_id, 'Modèle', '', true),
    (v_paul_template, v_paul_id, 'Modèle', '', true),
    (v_lea_template, v_lea_id, 'Modèle', '', true);
  INSERT INTO public.template_line (id, template_id, name, amount, kind, recurrence, description, asset_id)
  VALUES
    (current_setting('test.loyer_tl_id')::uuid, v_maya_template, 'Loyer', 'ct-1500',
     'expense', 'fixed', '', NULL),
    (current_setting('test.versee_tl_id')::uuid, v_maya_template, 'Épargne pro', 'ct-300',
     'saving', 'fixed', '', v_compte_pro_id),
    (current_setting('test.paul_tl_id')::uuid, v_paul_template, 'Loyer', 'ct-900',
     'expense', 'fixed', '', NULL),
    (current_setting('test.lea_tl_id')::uuid, v_lea_template, 'Loyer', 'ct-800',
     'expense', 'fixed', '', NULL);

  INSERT INTO public.monthly_budget (id, user_id, template_id, month, year, description)
  VALUES
    (v_novembre, v_maya_id, v_maya_template, 11, 2026, 'Novembre'),
    (v_octobre, v_maya_id, v_maya_template, 10, 2026, 'Octobre'),
    (v_paul_budget, v_paul_id, v_paul_template, 11, 2026, 'Novembre'),
    (v_lea_budget, v_lea_id, v_lea_template, 11, 2026, 'Novembre');
  INSERT INTO public.budget_line (
    id, budget_id, template_line_id, name, amount, kind, recurrence, checked_at,
    account_id, asset_id, savings_goal_id
  ) VALUES
    (current_setting('test.loyer_id')::uuid, v_novembre, current_setting('test.loyer_tl_id')::uuid,
     'Loyer', 'ct-1500', 'expense', 'fixed', NULL, NULL, NULL, NULL),
    (current_setting('test.courses_id')::uuid, v_novembre, NULL,
     'Courses', 'ct-400', 'expense', 'one_off', NULL, NULL, NULL, NULL),
    (current_setting('test.vacances_id')::uuid, v_novembre, NULL,
     'Vacances', 'ct-200', 'saving', 'fixed', NULL, NULL, NULL, current_setting('test.goal_id')::uuid),
    (current_setting('test.electricite_id')::uuid, v_octobre, NULL,
     'Électricité', 'ct-90', 'expense', 'fixed', NULL, NULL, NULL, NULL),
    (current_setting('test.assurance_id')::uuid, v_novembre, NULL,
     'Assurance', 'ct-250', 'expense', 'fixed', now() - interval '2 days', NULL, NULL, NULL),
    (current_setting('test.revolut_line_id')::uuid, v_novembre, NULL,
     'Abonnement', 'ct-15', 'expense', 'fixed', NULL, v_revolut_id, NULL, NULL),
    (current_setting('test.versee_id')::uuid, v_novembre, current_setting('test.versee_tl_id')::uuid,
     'Épargne pro', 'ct-300', 'saving', 'fixed', NULL, NULL, v_compte_pro_id, NULL),
    (current_setting('test.paul_line_id')::uuid, v_paul_budget, current_setting('test.paul_tl_id')::uuid,
     'Loyer', 'ct-900', 'expense', 'fixed', NULL, NULL, NULL, NULL),
    (current_setting('test.lea_line_id')::uuid, v_lea_budget, current_setting('test.lea_tl_id')::uuid,
     'Loyer', 'ct-800', 'expense', 'fixed', NULL, NULL, NULL, NULL);

  -- A real of 120 under Courses, checked after Compte pro's last entry; an
  -- imprévu without account.
  INSERT INTO public.transaction (id, budget_id, budget_line_id, name, amount, kind, checked_at)
  VALUES
    (current_setting('test.courses_real_id')::uuid, v_novembre,
     current_setting('test.courses_id')::uuid, 'Migros', 'ct-120', 'expense', now() - interval '1 day'),
    (current_setting('test.imprevu_id')::uuid, v_novembre, NULL,
     'Café', 'ct-60', 'expense', now() - interval '1 day');
END $$;

-- As Maya, before the migration: Courses moves no account.
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.maya_id'))::text,
  true
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.list_asset_movements(now() - interval '10 days')
    WHERE id IN (current_setting('test.courses_id')::uuid, current_setting('test.courses_real_id')::uuid)
  ) THEN
    RAISE EXCEPTION 'FAIL: before the migration Courses must move no account';
  END IF;
END $$;

RESET ROLE;

-- Inserting the goal's prévision already advanced its revision.
SELECT set_config('test.revision_before', (
  SELECT balance_revision::text FROM public.savings_goal WHERE id = current_setting('test.goal_id')::uuid
), true);

\ir ../migrations/20261202120100_movements_take_default_account.sql

DO $$
DECLARE
  v_compte_pro_id uuid := current_setting('test.compte_pro_id')::uuid;
  v_paul_compte_id uuid := current_setting('test.paul_compte_id')::uuid;
BEGIN
  -- Loyer, its prévision, a past month's, a goal's and Courses take Compte pro.
  IF (SELECT account_id FROM public.template_line WHERE id = current_setting('test.loyer_tl_id')::uuid)
       IS DISTINCT FROM v_compte_pro_id
    OR EXISTS (
      SELECT 1 FROM public.budget_line
      WHERE id IN (
        current_setting('test.loyer_id')::uuid, current_setting('test.courses_id')::uuid,
        current_setting('test.vacances_id')::uuid, current_setting('test.electricite_id')::uuid
      )
      AND account_id IS DISTINCT FROM v_compte_pro_id
    )
  THEN
    RAISE EXCEPTION 'FAIL: CA11 Loyer, its prévision, Électricité, Vacances and Courses must take Compte pro';
  END IF;

  IF (SELECT balance_revision FROM public.savings_goal WHERE id = current_setting('test.goal_id')::uuid)
       <> current_setting('test.revision_before')::bigint + 1
  THEN
    RAISE EXCEPTION 'FAIL: the goal of Vacances must advance its revision once';
  END IF;

  -- Rien d'autre ne change.
  IF (SELECT account_id FROM public.budget_line WHERE id = current_setting('test.assurance_id')::uuid) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: CA11 a checked prévision must keep no account';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.transaction
    WHERE id IN (current_setting('test.imprevu_id')::uuid, current_setting('test.courses_real_id')::uuid)
      AND account_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: CA11 a movement, imprévu or real, must keep no account';
  END IF;
  IF (SELECT account_id FROM public.budget_line WHERE id = current_setting('test.revolut_line_id')::uuid)
       IS DISTINCT FROM current_setting('test.revolut_id')::uuid
  THEN
    RAISE EXCEPTION 'FAIL: a prévision already on Revolut must stay there';
  END IF;
  IF (SELECT account_id FROM public.budget_line WHERE id = current_setting('test.versee_id')::uuid) IS NOT NULL
    OR (SELECT account_id FROM public.template_line WHERE id = current_setting('test.versee_tl_id')::uuid) IS NOT NULL
  THEN
    RAISE EXCEPTION 'FAIL: a row « Versée sur » the default account must keep no account';
  END IF;

  -- Each owner's own default; none without one.
  IF (SELECT account_id FROM public.template_line WHERE id = current_setting('test.paul_tl_id')::uuid)
       IS DISTINCT FROM v_paul_compte_id
    OR (SELECT account_id FROM public.budget_line WHERE id = current_setting('test.paul_line_id')::uuid)
       IS DISTINCT FROM v_paul_compte_id
  THEN
    RAISE EXCEPTION 'FAIL: Paul''s rows must take his own default account';
  END IF;
  IF (SELECT account_id FROM public.template_line WHERE id = current_setting('test.lea_tl_id')::uuid) IS NOT NULL
    OR (SELECT account_id FROM public.budget_line WHERE id = current_setting('test.lea_line_id')::uuid) IS NOT NULL
  THEN
    RAISE EXCEPTION 'FAIL: CA11 without a default account nothing changes';
  END IF;

  -- A row rewritten by the second pass would move to a new ctid.
  PERFORM set_config('test.rows_after_first_pass', (
    SELECT md5(string_agg(row_version, ',' ORDER BY row_version)) FROM (
      SELECT id::text || ctid::text AS row_version FROM public.budget_line
      UNION ALL
      SELECT id::text || ctid::text FROM public.template_line
    ) AS rows
  ), true);
END $$;

\ir ../migrations/20261202120100_movements_take_default_account.sql

DO $$
BEGIN
  IF (
    SELECT md5(string_agg(row_version, ',' ORDER BY row_version)) FROM (
      SELECT id::text || ctid::text AS row_version FROM public.budget_line
      UNION ALL
      SELECT id::text || ctid::text FROM public.template_line
    ) AS rows
  ) <> current_setting('test.rows_after_first_pass') THEN
    RAISE EXCEPTION 'FAIL: the second pass must change no row';
  END IF;
  IF (SELECT balance_revision FROM public.savings_goal WHERE id = current_setting('test.goal_id')::uuid)
       <> current_setting('test.revision_before')::bigint + 1
  THEN
    RAISE EXCEPTION 'FAIL: the second pass must not advance the goal revision';
  END IF;
END $$;

-- As Maya, after the migration: Courses and its real of 120 now move Compte
-- pro, and so does the rent once she checks it.
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.maya_id'))::text,
  true
);

DO $$
DECLARE
  v_compte_pro_id uuid := current_setting('test.compte_pro_id')::uuid;
  v_since timestamptz := now() - interval '10 days';
  v_line public.budget_line;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.list_asset_movements(v_since)
    WHERE movement = 'line' AND id = current_setting('test.courses_id')::uuid
      AND account_id = v_compte_pro_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.list_asset_movements(v_since)
    WHERE movement = 'real' AND id = current_setting('test.courses_real_id')::uuid
  ) THEN
    RAISE EXCEPTION 'FAIL: after the migration Courses and its real must move Compte pro';
  END IF;

  v_line := public.toggle_budget_line_check(current_setting('test.loyer_id')::uuid);
  IF NOT EXISTS (
    SELECT 1 FROM public.list_asset_movements(v_since)
    WHERE movement = 'line' AND id = v_line.id AND account_id = v_compte_pro_id
  ) THEN
    RAISE EXCEPTION 'FAIL: CA11 the checked rent must move Compte pro';
  END IF;

  RAISE NOTICE 'DEFAULT ACCOUNT BACKFILL: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
