-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Same functions, arguments, refusals and answers as v0.67.0 calls, with less
-- code: rows are read from JSON through their own type instead of a cast per
-- column, and a check is one UPDATE instead of a locked read, a test, a write and
-- a read.

CREATE OR REPLACE FUNCTION public.create_template_with_lines(
  p_user_id uuid,
  p_name text,
  p_description text DEFAULT NULL,
  p_is_default boolean DEFAULT false,
  p_lines jsonb DEFAULT NULL
) RETURNS json
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_template public.template%ROWTYPE;
  v_lines jsonb;
BEGIN
  IF (SELECT auth.uid()) IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Template creation denied: access not allowed'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_lines) AS line
    CROSS JOIN LATERAL jsonb_array_elements_text(line -> 'tag_ids') AS requested(tag_id)
    LEFT JOIN public.tag owned
      ON owned.id = requested.tag_id::uuid AND owned.user_id = p_user_id
    WHERE owned.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Tag access denied' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.template (user_id, name, description, is_default)
  VALUES (p_user_id, p_name, p_description, p_is_default)
  RETURNING * INTO v_template;

  -- The ids are drawn here so that the tags can name their line.
  SELECT jsonb_agg(line || jsonb_build_object('id', gen_random_uuid()))
  INTO v_lines
  FROM jsonb_array_elements(p_lines) AS line;

  INSERT INTO public.template_line (
    id, template_id, name, amount, kind, recurrence, description,
    savings_goal_id, asset_id, account_id,
    original_amount, original_currency, target_currency, exchange_rate
  )
  SELECT l.id, v_template.id, l.name, l.amount, l.kind, l.recurrence,
         l.description, l.savings_goal_id, l.asset_id, l.account_id,
         l.original_amount, l.original_currency, l.target_currency,
         l.exchange_rate
  FROM jsonb_populate_recordset(NULL::public.template_line, v_lines) l;

  INSERT INTO public.template_line_tag (template_line_id, tag_id)
  SELECT (line ->> 'id')::uuid, requested.tag_id::uuid
  FROM jsonb_array_elements(v_lines) AS line
  CROSS JOIN LATERAL jsonb_array_elements_text(line -> 'tag_ids') AS requested(tag_id)
  ON CONFLICT DO NOTHING;

  RETURN to_jsonb(v_template) || jsonb_build_object('template_lines', COALESCE(
    (
      SELECT jsonb_agg(to_jsonb(tl) || jsonb_build_object('tag_ids', ARRAY(
        SELECT link.tag_id FROM public.template_line_tag link
        WHERE link.template_line_id = tl.id
        ORDER BY link.tag_id
      )))
      FROM public.template_line tl
      WHERE tl.template_id = v_template.id
    ),
    '[]'::jsonb
  ));
END;
$$;

CREATE OR REPLACE FUNCTION public.create_budget_lines_spread(
  p_spread_group_id uuid,
  p_lines jsonb DEFAULT '[]'::jsonb,
  p_source_budget_line_id uuid DEFAULT NULL,
  p_source_transaction_id uuid DEFAULT NULL
) RETURNS SETOF public.budget_line
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_source_count int := num_nonnulls(
    p_source_budget_line_id, p_source_transaction_id
  );
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  -- A retry with the same key waits for the first call, then is refused instead
  -- of writing the group twice.
  PERFORM pg_advisory_xact_lock(
    hashtext('create_budget_lines_spread'),
    hashtext(p_spread_group_id::text)
  );
  IF EXISTS (
    SELECT 1 FROM public.budget_line WHERE spread_group_id = p_spread_group_id
  ) THEN
    RAISE EXCEPTION 'Spread group already exists' USING ERRCODE = 'P0001';
  END IF;

  IF v_source_count > 1 THEN
    RAISE EXCEPTION 'Exactly one spread source type is allowed'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_lines) AS l(budget_id uuid)
    LEFT JOIN public.monthly_budget mb
      ON mb.id = l.budget_id AND mb.user_id = v_uid
    WHERE mb.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Budget access denied' USING ERRCODE = 'P0001';
  END IF;

  -- Without this the source would be deleted and nothing written.
  IF v_source_count = 1 AND jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Spread source provided with no target lines'
      USING ERRCODE = 'P0001';
  END IF;

  -- Deleted before the insert: of two calls on one source, only the first one
  -- finds it.
  IF p_source_budget_line_id IS NOT NULL THEN
    DELETE FROM public.budget_line bl
    USING public.monthly_budget mb
    WHERE bl.id = p_source_budget_line_id
      AND mb.id = bl.budget_id
      AND mb.user_id = v_uid;
  ELSIF p_source_transaction_id IS NOT NULL THEN
    DELETE FROM public.transaction t
    USING public.monthly_budget mb
    WHERE t.id = p_source_transaction_id
      AND mb.id = t.budget_id
      AND mb.user_id = v_uid;
  END IF;
  IF v_source_count = 1 AND NOT FOUND THEN
    RAISE EXCEPTION 'Spread source unavailable' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  INSERT INTO public.budget_line (
    budget_id, name, amount, kind, recurrence, spread_group_id,
    savings_goal_id, asset_id, account_id,
    original_amount, original_currency, target_currency, exchange_rate
  )
  SELECT l.budget_id, l.name, l.amount, l.kind, l.recurrence, p_spread_group_id,
         l.savings_goal_id, l.asset_id, l.account_id,
         l.original_amount, l.original_currency, l.target_currency,
         l.exchange_rate
  FROM jsonb_populate_recordset(NULL::public.budget_line, p_lines) l
  RETURNING *;
END;
$$;

-- A second toggle at the same moment waits for the row, then reads it again: two
-- taps still cancel out.
CREATE OR REPLACE FUNCTION public.toggle_budget_line_check(p_budget_line_id uuid)
RETURNS public.budget_line
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_result public.budget_line;
BEGIN
  UPDATE public.budget_line bl
  SET checked_at = CASE WHEN bl.checked_at IS NULL THEN now() END
  FROM public.monthly_budget mb
  WHERE bl.id = p_budget_line_id
    AND mb.id = bl.budget_id
    AND mb.user_id = (SELECT auth.uid())
  RETURNING bl.* INTO v_result;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Budget line not found or access denied';
  END IF;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_transaction_check(p_transaction_id uuid)
RETURNS public.transaction
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_result public.transaction;
BEGIN
  UPDATE public.transaction t
  SET checked_at = CASE WHEN t.checked_at IS NULL THEN now() END
  FROM public.monthly_budget mb
  WHERE t.id = p_transaction_id
    AND mb.id = t.budget_id
    AND mb.user_id = (SELECT auth.uid())
  RETURNING t.* INTO v_result;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found or access denied';
  END IF;
  RETURN v_result;
END;
$$;
