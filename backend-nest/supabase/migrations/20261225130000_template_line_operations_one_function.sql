-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Editing the lines of a Mois Type was one function calling two others, each
-- column named in two ladders of CASE and in two identical projections. It is one
-- function now: a patch is laid over the row it changes, so a key that is absent
-- keeps the value and an explicit null clears it. Same name, arguments, refusals
-- and answer as v0.67.0 calls.

CREATE OR REPLACE FUNCTION public.apply_template_line_operations_with_tags(
  p_template_id uuid,
  p_budget_ids uuid[] DEFAULT ARRAY[]::uuid[],
  p_delete_ids uuid[] DEFAULT ARRAY[]::uuid[],
  p_updated_lines jsonb DEFAULT '[]'::jsonb,
  p_created_lines jsonb DEFAULT '[]'::jsonb,
  p_line_tag_pairs jsonb DEFAULT '[]'::jsonb
) RETURNS uuid[]
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_patch jsonb;
  v_affected_budget_ids uuid[] := '{}';
  v_tagged_line_ids uuid[];
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.template t
    WHERE t.id = p_template_id AND t.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Template % not found or access denied', p_template_id
      USING ERRCODE = 'P0001';
  END IF;

  -- Owning the template says nothing about the budgets the caller names.
  IF EXISTS (
    SELECT 1
    FROM unnest(p_budget_ids) AS requested(id)
    LEFT JOIN public.monthly_budget mb
      ON mb.id = requested.id AND mb.user_id = v_uid
    WHERE mb.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Budget access denied' USING ERRCODE = 'P0001';
  END IF;

  FOR v_patch IN SELECT jsonb_array_elements(p_updated_lines) LOOP
    UPDATE public.template_line tl
    SET (
      name, amount, kind, recurrence, description,
      savings_goal_id, asset_id, account_id,
      original_amount, original_currency, target_currency, exchange_rate
    ) = (
      SELECT p.name, p.amount, p.kind, p.recurrence, p.description,
             p.savings_goal_id, p.asset_id, p.account_id,
             p.original_amount, p.original_currency, p.target_currency,
             p.exchange_rate
      FROM jsonb_populate_record(tl, v_patch) p
    )
    WHERE tl.id = (v_patch ->> 'id')::uuid
      AND tl.template_id = p_template_id;
  END LOOP;

  INSERT INTO public.template_line (
    id, template_id, name, amount, kind, recurrence, description,
    savings_goal_id, asset_id, account_id,
    original_amount, original_currency, target_currency, exchange_rate
  )
  SELECT l.id, p_template_id, l.name, l.amount, l.kind, l.recurrence,
         l.description, l.savings_goal_id, l.asset_id, l.account_id,
         l.original_amount, l.original_currency, l.target_currency,
         l.exchange_rate
  FROM jsonb_populate_recordset(NULL::public.template_line, p_created_lines) l;

  WITH deleted AS (
    DELETE FROM public.budget_line bl
    WHERE bl.template_line_id = ANY(p_delete_ids)
      AND bl.budget_id = ANY(p_budget_ids)
      AND NOT bl.is_manually_adjusted
    RETURNING bl.budget_id
  )
  SELECT v_affected_budget_ids || array_agg(deleted.budget_id)
  INTO v_affected_budget_ids
  FROM deleted;

  FOR v_patch IN SELECT jsonb_array_elements(p_updated_lines) LOOP
    WITH updated AS (
      UPDATE public.budget_line bl
      SET (
        name, amount, kind, recurrence,
        savings_goal_id, asset_id, account_id,
        original_amount, original_currency, target_currency, exchange_rate
      ) = (
        SELECT p.name, p.amount, p.kind, p.recurrence,
               p.savings_goal_id, p.asset_id, p.account_id,
               p.original_amount, p.original_currency, p.target_currency,
               p.exchange_rate
        FROM jsonb_populate_record(
          bl,
          -- An excluded budget is outside the goal's dates: the line changes
          -- there too, but keeps its own goal.
          CASE WHEN v_patch -> 'excluded_budget_ids' ? bl.budget_id::text
            THEN v_patch - 'savings_goal_id'
            ELSE v_patch
          END
        ) p
      )
      WHERE bl.template_line_id = (v_patch ->> 'id')::uuid
        AND bl.budget_id = ANY(p_budget_ids)
        AND NOT bl.is_manually_adjusted
      RETURNING bl.budget_id
    )
    SELECT v_affected_budget_ids || array_agg(updated.budget_id)
    INTO v_affected_budget_ids
    FROM updated;
  END LOOP;

  WITH created AS (
    INSERT INTO public.budget_line (
      budget_id, template_line_id, name, amount, kind, recurrence,
      savings_goal_id, asset_id, account_id,
      original_amount, original_currency, target_currency, exchange_rate
    )
    SELECT target.budget_id, l.id, l.name, l.amount, l.kind, l.recurrence,
           l.savings_goal_id, l.asset_id, l.account_id,
           l.original_amount, l.original_currency, l.target_currency,
           l.exchange_rate
    FROM jsonb_array_elements(p_created_lines) AS op(line)
    CROSS JOIN LATERAL jsonb_populate_record(
      NULL::public.template_line, op.line
    ) l
    CROSS JOIN unnest(p_budget_ids) AS target(budget_id)
    WHERE (op.line -> 'excluded_budget_ids' ? target.budget_id::text)
      IS NOT TRUE
    RETURNING budget_id
  )
  SELECT v_affected_budget_ids || array_agg(created.budget_id)
  INTO v_affected_budget_ids
  FROM created;

  DELETE FROM public.template_line tl
  WHERE tl.template_id = p_template_id AND tl.id = ANY(p_delete_ids);

  SELECT array_agg(pair.template_line_id)
  INTO v_tagged_line_ids
  FROM jsonb_to_recordset(p_line_tag_pairs) AS pair(template_line_id uuid);

  DELETE FROM public.template_line_tag link
  WHERE link.template_line_id = ANY(v_tagged_line_ids);

  INSERT INTO public.template_line_tag (template_line_id, tag_id)
  SELECT pair.template_line_id, unnest(pair.tag_ids)
  FROM jsonb_to_recordset(p_line_tag_pairs)
    AS pair(template_line_id uuid, tag_ids uuid[]);

  DELETE FROM public.budget_line_tag link
  USING public.budget_line bl
  WHERE link.budget_line_id = bl.id
    AND bl.template_line_id = ANY(v_tagged_line_ids)
    AND bl.budget_id = ANY(p_budget_ids)
    AND NOT bl.is_manually_adjusted;

  INSERT INTO public.budget_line_tag (budget_line_id, tag_id)
  SELECT bl.id, link.tag_id
  FROM public.budget_line bl
  JOIN public.template_line_tag link ON link.template_line_id = bl.template_line_id
  WHERE bl.template_line_id = ANY(v_tagged_line_ids)
    AND bl.budget_id = ANY(p_budget_ids)
    AND NOT bl.is_manually_adjusted
  ON CONFLICT DO NOTHING;

  RETURN ARRAY(SELECT DISTINCT unnest(v_affected_budget_ids));
END;
$$;

DROP FUNCTION public.apply_template_line_operations(
  uuid, uuid[], uuid[], jsonb, jsonb
);
DROP FUNCTION public.bulk_replace_template_line_tags_and_sync(jsonb, uuid[]);
DROP FUNCTION public.replace_template_line_tags(uuid, uuid[]);
