-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- A PIN change re-encrypts every amount of a person through one function whose
-- payload is keyed by table, so a new encrypted table is one more line in the
-- list below instead of one more function.
--
-- v0.67.0 calls rekey_user_encrypted_data_with_starting_amount, which hands over
-- to the asset transfers version and to the core: those three stay while v0.67.0
-- can still be put back. The three older versions have no caller left.

DROP FUNCTION public.rekey_user_encrypted_data(
  uuid, jsonb, jsonb, jsonb, jsonb, jsonb, text
);
DROP FUNCTION public.rekey_user_encrypted_data_with_plan_withdrawals(
  uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text
);
DROP FUNCTION public.rekey_user_encrypted_data_with_asset_snapshots(
  uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text
);

-- 20261122120000 cleared these amounts, but a v0.66.0 server still running at
-- that moment could write one more. Nothing reads them any more.
UPDATE public.user_reconciliation
SET starting_amount = NULL
WHERE starting_amount IS NOT NULL;

CREATE FUNCTION public.rekey_user_encrypted_data(
  p_user_id uuid,
  p_payload jsonb,
  p_key_check text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_owner constant text := 't.user_id = $1';
  v_month constant text :=
    't.budget_id IN (SELECT b.id FROM public.monthly_budget b WHERE b.user_id = $1)';
  v_template constant text :=
    't.template_id IN (SELECT m.id FROM public.template m WHERE m.user_id = $1)';
  v_table record;
  v_rows jsonb;
  v_carried integer;
  v_held integer;
  v_updated integer;
  v_unread jsonb := p_payload;
BEGIN
  IF p_user_id IS NULL OR p_key_check IS NULL THEN
    RAISE EXCEPTION 'rekey: p_user_id and p_key_check are required'
      USING ERRCODE = 'P0001';
  END IF;

  -- Same order as the versions still installed, so two of them cannot deadlock.
  -- The other five tables are not locked: everybody writes to them all day, and
  -- a write that waited for the lock would still land under the old key.
  LOCK TABLE
    public.savings_goal_plan_withdrawal,
    public.asset_snapshot,
    public.asset_transfer
    IN SHARE ROW EXCLUSIVE MODE;
  PERFORM 1 FROM public.user_encryption_key
  WHERE user_id = p_user_id
  FOR UPDATE;

  FOR v_table IN
    SELECT * FROM (VALUES
      ('budget_line', ARRAY['amount', 'original_amount'], v_month),
      ('transaction', ARRAY['amount', 'original_amount'], v_month),
      ('template_line', ARRAY['amount', 'original_amount'], v_template),
      ('savings_goal',
        ARRAY['target_amount', 'original_target_amount', 'initial_amount'],
        v_owner),
      ('monthly_budget', ARRAY['ending_balance'], v_owner),
      ('savings_goal_plan_withdrawal', ARRAY['amount'], v_owner),
      ('asset_snapshot', ARRAY['value'], v_owner),
      ('asset_transfer', ARRAY['amount'], v_owner)
    ) AS encrypted(name, columns, owned)
  LOOP
    v_rows := p_payload -> v_table.name;
    v_unread := v_unread - v_table.name;
    v_carried := COALESCE(jsonb_array_length(v_rows), 0);

    -- A row written after the backend read its payload would keep an amount the
    -- new key cannot open: refuse, nothing is certified yet.
    EXECUTE format(
      'SELECT count(*) FROM public.%I t WHERE %s', v_table.name, v_table.owned
    ) INTO v_held USING p_user_id;
    IF v_held <> v_carried THEN
      RAISE EXCEPTION 'rekey: % holds % rows, payload carries %',
        v_table.name, v_held, v_carried USING ERRCODE = 'P0001';
    END IF;

    EXECUTE format(
      'UPDATE public.%1$I t SET %2$s
       FROM jsonb_populate_recordset(NULL::public.%1$I, $2) AS item
       WHERE t.id = item.id AND %3$s',
      v_table.name,
      (SELECT string_agg(format('%1$I = item.%1$I', c), ', ')
       FROM unnest(v_table.columns) AS c),
      v_table.owned
    ) USING p_user_id, v_rows;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> v_carried THEN
      RAISE EXCEPTION 'rekey: % expected % rows, got %',
        v_table.name, v_carried, v_updated USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  IF v_unread IS DISTINCT FROM '{}'::jsonb THEN
    RAISE EXCEPTION 'rekey: payload names unknown tables'
      USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.user_reconciliation r
    WHERE r.user_id = p_user_id AND r.starting_amount IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'rekey: user_reconciliation still holds a starting amount'
      USING ERRCODE = 'P0001';
  END IF;

  -- Last: it certifies the new key for everything above.
  UPDATE public.user_encryption_key
  SET key_check = p_key_check, updated_at = now()
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rekey: no encryption key to certify'
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

ALTER FUNCTION public.rekey_user_encrypted_data(uuid, jsonb, text)
  OWNER TO postgres;
REVOKE ALL ON FUNCTION public.rekey_user_encrypted_data(uuid, jsonb, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rekey_user_encrypted_data(uuid, jsonb, text)
  TO service_role;
