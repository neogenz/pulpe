-- PUL-402: suggestions are owner-insert-only for client roles, with 2000 Unicode
-- code points at most and a known category.

BEGIN;

SELECT set_config('test.suggestion_owner_id', gen_random_uuid()::text, true);
SELECT set_config('test.suggestion_other_id', gen_random_uuid()::text, true);

INSERT INTO auth.users (id, email, encrypted_password, instance_id, aud, role)
VALUES
  (current_setting('test.suggestion_owner_id')::uuid,
   'suggestion-owner@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated'),
  (current_setting('test.suggestion_other_id')::uuid,
   'suggestion-other@local.test', 'fake',
   '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated');

DO $$
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.user_suggestion', 'message', 'INSERT')
    OR has_column_privilege('authenticated', 'public.user_suggestion', 'linear_issue_id', 'INSERT')
    OR has_column_privilege('authenticated', 'public.user_suggestion', 'created_at', 'INSERT')
    OR has_table_privilege('authenticated', 'public.user_suggestion', 'SELECT')
    OR has_table_privilege('authenticated', 'public.user_suggestion', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.user_suggestion', 'DELETE')
  THEN
    RAISE EXCEPTION 'FAIL: authenticated must insert only the client columns, nothing else';
  END IF;

  IF has_table_privilege('anon', 'public.user_suggestion', 'INSERT')
    OR has_table_privilege('anon', 'public.user_suggestion', 'SELECT')
    OR has_table_privilege('anon', 'public.user_suggestion', 'UPDATE')
    OR has_table_privilege('anon', 'public.user_suggestion', 'DELETE')
  THEN
    RAISE EXCEPTION 'FAIL: anon must have no suggestion privileges';
  END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.suggestion_owner_id'))::text,
  true
);

INSERT INTO public.user_suggestion (
  user_id, category, message, platform, app_version, screen
) VALUES (
  current_setting('test.suggestion_owner_id')::uuid,
  NULL,
  repeat('😀', 2000),
  'ios',
  '1.15.0',
  'account'
);

DO $$
DECLARE
  v_blocked boolean;
BEGIN
  v_blocked := false;
  BEGIN
    INSERT INTO public.user_suggestion (
      user_id, message, platform, app_version, screen
    ) VALUES (
      current_setting('test.suggestion_owner_id')::uuid,
      repeat('😀', 2001), 'ios', '1.15.0', 'account'
    );
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: message over 2000 Unicode code points must be rejected';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.user_suggestion (
      user_id, category, message, platform, app_version, screen
    ) VALUES (
      current_setting('test.suggestion_owner_id')::uuid,
      'bug', 'Salut', 'ios', '1.15.0', 'account'
    );
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: unknown category must be rejected';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.user_suggestion (
      user_id, message, platform, app_version, screen
    ) VALUES (
      current_setting('test.suggestion_other_id')::uuid,
      'Salut', 'ios', '1.15.0', 'account'
    );
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: foreign insert must be rejected by RLS';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.user_suggestion (
      user_id, message, platform, app_version, screen, linear_issue_id
    ) VALUES (
      current_setting('test.suggestion_owner_id')::uuid,
      'Salut', 'ios', '1.15.0', 'account', 'PUL-1'
    );
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: a client must not choose the Linear ticket of its row';
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM * FROM public.user_suggestion;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: authenticated SELECT must be denied, even on own row';
  END IF;

  v_blocked := false;
  BEGIN
    UPDATE public.user_suggestion SET linear_issue_id = 'PUL-1';
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: authenticated UPDATE must be denied, even on own row';
  END IF;

  v_blocked := false;
  BEGIN
    DELETE FROM public.user_suggestion;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: authenticated DELETE must be denied, even on own row';
  END IF;
END $$;

RESET ROLE;

SET LOCAL ROLE anon;
DO $$
DECLARE
  v_blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.user_suggestion (
      user_id, message, platform, app_version, screen
    ) VALUES (
      current_setting('test.suggestion_owner_id')::uuid,
      'Salut', 'web', '1.15.0', '/budget'
    );
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: anon INSERT must be denied';
  END IF;
END $$;

RESET ROLE;

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.user_suggestion
  WHERE user_id IN (
    current_setting('test.suggestion_owner_id')::uuid,
    current_setting('test.suggestion_other_id')::uuid
  );
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: exactly one owner row must remain, found %', v_count;
  END IF;

  RAISE NOTICE 'USER SUGGESTION RLS: ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
