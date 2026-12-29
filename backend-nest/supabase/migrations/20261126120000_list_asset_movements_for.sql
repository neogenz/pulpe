-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Baseline: the whole schema as v0.67.0 left it, written by `supabase migration
-- squash` from every migration up to this version. Only a new database runs it.

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

-- A new Supabase database opens every new object to these three roles and the
-- dump below only holds grants: without these lines, a fresh install would give
-- back what the migrations took away. The project's own defaults are set last.
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "anon", "authenticated", "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "anon", "authenticated", "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "anon", "authenticated", "service_role";

-- Dropped by an early migration, which a dump cannot show.
DROP EXTENSION IF EXISTS "pg_net";

COMMENT ON SCHEMA "public" IS 'standard public schema';

CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";

CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";

-- Created in public, then moved, as the migrations did: its functions keep the
-- grants they received there.
CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA "public";
ALTER EXTENSION "pg_trgm" SET SCHEMA "extensions";

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";

CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";

CREATE TYPE "public"."priority_level" AS ENUM (
    'HIGH',
    'MEDIUM',
    'LOW'
);

ALTER TYPE "public"."priority_level" OWNER TO "postgres";

CREATE TYPE "public"."savings_goal_status" AS ENUM (
    'ACTIVE',
    'COMPLETED',
    'PAUSED'
);

ALTER TYPE "public"."savings_goal_status" OWNER TO "postgres";

CREATE TYPE "public"."transaction_kind" AS ENUM (
    'income',
    'expense',
    'saving'
);

ALTER TYPE "public"."transaction_kind" OWNER TO "postgres";

CREATE TYPE "public"."transaction_recurrence" AS ENUM (
    'fixed',
    'one_off'
);

ALTER TYPE "public"."transaction_recurrence" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."align_allocated_transaction_kind"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.transaction t
  SET kind = NEW.kind
  WHERE t.budget_line_id = NEW.id
    AND t.kind IS DISTINCT FROM NEW.kind;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."align_allocated_transaction_kind"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_savings_goal_deletion"("p_goal_id" "uuid", "p_mode" "text", "p_revision" "jsonb") RETURNS TABLE("budget_id" "uuid")
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_current_revision jsonb;
  v_budget_ids uuid[] := '{}'::uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  IF p_mode NOT IN (
    'goal_only',
    'goal_and_forecasts',
    'goal_forecasts_and_transactions'
  ) THEN
    RAISE EXCEPTION 'Savings goal deletion mode invalid'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_revision IS NULL
    OR jsonb_typeof(p_revision) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_revision->'templateLines') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_revision->'budgetLines') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_revision->'transactions') IS DISTINCT FROM 'array'
  THEN
    RAISE EXCEPTION 'Savings goal deletion revision invalid'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('apply_savings_goal_deletion'),
    hashtext(p_goal_id::text)
  );

  PERFORM 1
  FROM public.savings_goal
  WHERE id = p_goal_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  -- Lock children before recomputing the revision. FK checks for new children
  -- and updates to these rows then serialize behind this decision.
  PERFORM 1
  FROM public.template_line tl
  JOIN public.template t ON t.id = tl.template_id
  WHERE tl.savings_goal_id = p_goal_id AND t.user_id = v_uid
  ORDER BY tl.id
  FOR UPDATE OF tl;

  PERFORM 1
  FROM public.budget_line bl
  JOIN public.monthly_budget mb ON mb.id = bl.budget_id
  WHERE bl.savings_goal_id = p_goal_id AND mb.user_id = v_uid
  ORDER BY bl.id
  FOR UPDATE OF bl;

  PERFORM 1
  FROM public.transaction tx
  JOIN public.budget_line bl ON bl.id = tx.budget_line_id
  JOIN public.monthly_budget mb ON mb.id = bl.budget_id
  WHERE bl.savings_goal_id = p_goal_id AND mb.user_id = v_uid
  ORDER BY tx.id
  FOR UPDATE OF tx;

  SELECT jsonb_build_object(
    'templateLines', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('id', tl.id, 'updatedAt', tl.updated_at)
        ORDER BY tl.id
      )
      FROM public.template_line tl
      JOIN public.template t ON t.id = tl.template_id
      WHERE tl.savings_goal_id = p_goal_id AND t.user_id = v_uid
    ), '[]'::jsonb),
    'budgetLines', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('id', bl.id, 'updatedAt', bl.updated_at)
        ORDER BY bl.id
      )
      FROM public.budget_line bl
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id
      WHERE bl.savings_goal_id = p_goal_id AND mb.user_id = v_uid
    ), '[]'::jsonb),
    'transactions', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('id', tx.id, 'updatedAt', tx.updated_at)
        ORDER BY tx.id
      )
      FROM public.transaction tx
      JOIN public.budget_line bl ON bl.id = tx.budget_line_id
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id
      WHERE bl.savings_goal_id = p_goal_id AND mb.user_id = v_uid
    ), '[]'::jsonb)
  ) INTO v_current_revision;

  IF NOT (
    (p_revision->'templateLines') @> (v_current_revision->'templateLines')
    AND (v_current_revision->'templateLines') @> (p_revision->'templateLines')
    AND jsonb_array_length(p_revision->'templateLines')
      = jsonb_array_length(v_current_revision->'templateLines')
    AND (p_revision->'budgetLines') @> (v_current_revision->'budgetLines')
    AND (v_current_revision->'budgetLines') @> (p_revision->'budgetLines')
    AND jsonb_array_length(p_revision->'budgetLines')
      = jsonb_array_length(v_current_revision->'budgetLines')
    AND (p_revision->'transactions') @> (v_current_revision->'transactions')
    AND (v_current_revision->'transactions') @> (p_revision->'transactions')
    AND jsonb_array_length(p_revision->'transactions')
      = jsonb_array_length(v_current_revision->'transactions')
  ) THEN
    RAISE EXCEPTION 'Savings goal deletion impact changed'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_mode <> 'goal_only' THEN
    SELECT COALESCE(array_agg(DISTINCT bl.budget_id), '{}'::uuid[])
    INTO v_budget_ids
    FROM public.budget_line bl
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    WHERE bl.savings_goal_id = p_goal_id AND mb.user_id = v_uid;
  END IF;

  IF p_mode = 'goal_forecasts_and_transactions' THEN
    DELETE FROM public.transaction tx
    USING public.budget_line bl, public.monthly_budget mb
    WHERE tx.budget_line_id = bl.id
      AND mb.id = bl.budget_id
      AND bl.savings_goal_id = p_goal_id
      AND mb.user_id = v_uid;
  END IF;

  IF p_mode <> 'goal_only' THEN
    DELETE FROM public.budget_line bl
    USING public.monthly_budget mb
    WHERE mb.id = bl.budget_id
      AND bl.savings_goal_id = p_goal_id
      AND mb.user_id = v_uid;

    DELETE FROM public.template_line tl
    USING public.template t
    WHERE t.id = tl.template_id
      AND tl.savings_goal_id = p_goal_id
      AND t.user_id = v_uid;
  END IF;

  DELETE FROM public.savings_goal
  WHERE id = p_goal_id AND user_id = v_uid;

  RETURN QUERY SELECT unnest(v_budget_ids);
END;
$$;

ALTER FUNCTION "public"."apply_savings_goal_deletion"("p_goal_id" "uuid", "p_mode" "text", "p_revision" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_savings_goal_generation_stop"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_min_period_index" integer) RETURNS TABLE("line_id" "uuid", "budget_id" "uuid")
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_eligible_count integer;
  v_expected_count integer := COALESCE(array_length(p_budget_line_ids, 1), 0);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  IF p_mode NOT IN ('freeze', 'remove') THEN
    RAISE EXCEPTION 'Generation stop mode invalid' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('apply_savings_goal_plan'),
    hashtext(p_goal_id::text)
  );

  IF NOT EXISTS (
    SELECT 1 FROM public.savings_goal
    WHERE id = p_goal_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  CREATE TEMP TABLE eligible_lines (line_id uuid, budget_id uuid)
    ON COMMIT DROP;

  INSERT INTO eligible_lines (line_id, budget_id)
  SELECT bl.id, bl.budget_id
  FROM public.budget_line bl
  JOIN public.monthly_budget mb ON mb.id = bl.budget_id
  WHERE bl.id = ANY(p_budget_line_ids)
    AND mb.user_id = v_uid
    AND bl.savings_goal_id = p_goal_id
    AND bl.kind = 'saving'::public.transaction_kind
    AND bl.checked_at IS NULL
    AND bl.is_manually_adjusted = false
    AND (mb.year * 12 + mb.month) >= p_min_period_index;

  SELECT COUNT(*) INTO v_eligible_count FROM eligible_lines;

  IF v_eligible_count <> v_expected_count THEN
    IF EXISTS (
      SELECT 1
      FROM unnest(p_budget_line_ids) AS requested(id)
      LEFT JOIN public.budget_line bl
        ON bl.id = requested.id
        AND bl.savings_goal_id = p_goal_id
        AND bl.kind = 'saving'::public.transaction_kind
      LEFT JOIN public.monthly_budget mb
        ON mb.id = bl.budget_id AND mb.user_id = v_uid
      WHERE bl.id IS NULL OR mb.id IS NULL
    ) THEN
      RAISE EXCEPTION 'Generation stop line not linked' USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.budget_line bl
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id AND mb.user_id = v_uid
      WHERE bl.id = ANY(p_budget_line_ids)
        AND bl.savings_goal_id = p_goal_id
        AND bl.checked_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Generation stop line already checked' USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.budget_line bl
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id AND mb.user_id = v_uid
      WHERE bl.id = ANY(p_budget_line_ids)
        AND bl.savings_goal_id = p_goal_id
        AND bl.is_manually_adjusted = true
    ) THEN
      RAISE EXCEPTION 'Generation stop line manually adjusted' USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.budget_line bl
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id AND mb.user_id = v_uid
      WHERE bl.id = ANY(p_budget_line_ids)
        AND bl.savings_goal_id = p_goal_id
        AND (mb.year * 12 + mb.month) < p_min_period_index
    ) THEN
      RAISE EXCEPTION 'Generation stop line in past period' USING ERRCODE = 'P0001';
    END IF;

    RAISE EXCEPTION 'Generation stop line not linked' USING ERRCODE = 'P0001';
  END IF;

  IF p_mode = 'freeze' THEN
    UPDATE public.budget_line bl
    SET savings_goal_id = NULL,
        is_manually_adjusted = true,
        updated_at = NOW()
    FROM eligible_lines t
    WHERE bl.id = t.line_id;
  ELSE
    DELETE FROM public.budget_line bl
    USING eligible_lines t
    WHERE bl.id = t.line_id;
  END IF;

  RETURN QUERY SELECT t.line_id, t.budget_id FROM eligible_lines t;
END;
$$;

ALTER FUNCTION "public"."apply_savings_goal_generation_stop"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_min_period_index" integer) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";

CREATE TABLE IF NOT EXISTS "public"."budget_line" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "budget_id" "uuid" NOT NULL,
    "template_line_id" "uuid",
    "savings_goal_id" "uuid",
    "name" "text" NOT NULL,
    "recurrence" "public"."transaction_recurrence" NOT NULL,
    "is_manually_adjusted" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "kind" "public"."transaction_kind" NOT NULL,
    "checked_at" timestamp with time zone,
    "amount" "text",
    "original_amount" "text",
    "original_currency" character varying(3),
    "target_currency" character varying(3),
    "exchange_rate" numeric(18,8),
    "spread_group_id" "uuid",
    "savings_withdrawal_group_id" "uuid",
    "source_savings_goal_id" "uuid",
    "source_savings_goal_name" "text",
    "is_savings_goal_plan_adjustment" boolean DEFAULT false NOT NULL,
    "asset_id" "uuid",
    "account_id" "uuid",
    CONSTRAINT "budget_line_account_not_asset" CHECK (("account_id" <> "asset_id")),
    CONSTRAINT "budget_line_plan_adjustment_shape" CHECK (((NOT "is_savings_goal_plan_adjustment") OR (("source_savings_goal_id" IS NOT NULL) AND ("kind" = 'income'::"public"."transaction_kind") AND ("recurrence" = 'one_off'::"public"."transaction_recurrence") AND ("savings_goal_id" IS NULL)))),
    CONSTRAINT "budget_line_source_savings_goal_name_not_blank" CHECK ((("source_savings_goal_name" IS NULL) OR ("btrim"("source_savings_goal_name") <> ''::"text"))),
    CONSTRAINT "budget_line_source_savings_goal_one_off_income" CHECK ((("source_savings_goal_name" IS NULL) OR (("kind" = 'income'::"public"."transaction_kind") AND ("recurrence" = 'one_off'::"public"."transaction_recurrence") AND ("savings_goal_id" IS NULL)))),
    CONSTRAINT "budget_line_source_savings_goal_snapshot" CHECK ((("source_savings_goal_id" IS NULL) OR ("source_savings_goal_name" IS NOT NULL))),
    CONSTRAINT "fx_metadata_coherent" CHECK (((("target_currency" IS NULL) AND ("original_amount" IS NULL) AND ("original_currency" IS NULL) AND ("exchange_rate" IS NULL)) OR (("target_currency" IS NOT NULL) AND ("original_currency" IS NULL) AND ("original_amount" IS NULL) AND ("exchange_rate" IS NULL)) OR (("target_currency" IS NOT NULL) AND ("original_currency" IS NOT NULL) AND ("original_amount" IS NOT NULL) AND ("exchange_rate" IS NOT NULL) AND (("original_currency")::"text" <> ("target_currency")::"text"))))
);

ALTER TABLE "public"."budget_line" OWNER TO "postgres";

COMMENT ON COLUMN "public"."budget_line"."checked_at" IS 'Timestamp when the budget line was marked as completed by the user. NULL means not yet completed.';

CREATE OR REPLACE FUNCTION "public"."apply_savings_goal_plan"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb" DEFAULT '[]'::"jsonb", "p_plan_withdrawals" "jsonb" DEFAULT '[]'::"jsonb") RETURNS SETOF "public"."budget_line"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  IF p_plan_withdrawals IS DISTINCT FROM '[]'::jsonb THEN
    RAISE EXCEPTION 'Legacy plan withdrawals require certified revision'
      USING ERRCODE = 'P0001';
  END IF;

  -- One order for everyone: plan lock, then withdrawal lock, then the goal row.
  PERFORM pg_advisory_xact_lock(
    hashtext('apply_savings_goal_plan'),
    hashtext(p_goal_id::text)
  );
  PERFORM pg_advisory_xact_lock(
    hashtext('savings_goal_withdrawal'),
    hashtext(p_goal_id::text)
  );
  PERFORM 1
  FROM public.savings_goal sg
  WHERE sg.id = p_goal_id AND sg.user_id = v_uid
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  SELECT * FROM public.apply_savings_goal_plan_core(
    p_goal_id, p_min_period_index, p_line_updates, p_plan_withdrawals
  );
END;
$$;

ALTER FUNCTION "public"."apply_savings_goal_plan"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_savings_goal_plan_core"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb" DEFAULT '[]'::"jsonb", "p_plan_withdrawals" "jsonb" DEFAULT '[]'::"jsonb") RETURNS SETOF "public"."budget_line"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_updated_ids uuid[];
  v_line_count integer;
  v_expected_line_count integer := jsonb_array_length(p_line_updates);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('apply_savings_goal_plan'),
    hashtext(p_goal_id::text)
  );

  IF NOT EXISTS (
    SELECT 1 FROM public.savings_goal
    WHERE id = p_goal_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month integer, year integer, amount text)
    WHERE p.month IS NULL
      OR p.year IS NULL
      OR p.month NOT BETWEEN 1 AND 12
      OR p.year NOT BETWEEN 1 AND 9999
      OR (p.year * 12 + p.month) < p_min_period_index
      OR (p.amount IS NOT NULL AND btrim(p.amount) = '')
  ) THEN
    RAISE EXCEPTION 'Plan line in past period' USING ERRCODE = 'P0001';
  END IF;

  IF (
    SELECT count(*)
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month integer, year integer, amount text)
  ) IS DISTINCT FROM (
    SELECT count(*)
    FROM (
      SELECT DISTINCT p.month, p.year
      FROM jsonb_to_recordset(p_plan_withdrawals)
        AS p(month integer, year integer, amount text)
    ) unique_periods
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal duplicate period' USING ERRCODE = 'P0001';
  END IF;

  WITH updated AS (
    UPDATE public.budget_line bl
    SET amount = u.amount,
        original_amount = NULL,
        original_currency = NULL,
        exchange_rate = NULL,
        is_manually_adjusted = true,
        updated_at = now()
    FROM jsonb_to_recordset(p_line_updates)
      AS u(budget_line_id uuid, amount text),
      public.monthly_budget mb
    WHERE bl.id = u.budget_line_id
      AND mb.id = bl.budget_id
      AND mb.user_id = v_uid
      AND bl.savings_goal_id = p_goal_id
      AND bl.kind = 'saving'::public.transaction_kind
      AND bl.checked_at IS NULL
      AND (mb.year * 12 + mb.month) >= p_min_period_index
    RETURNING bl.id
  )
  SELECT array_agg(id) INTO v_updated_ids FROM updated;

  v_line_count := COALESCE(array_length(v_updated_ids, 1), 0);
  IF v_line_count <> v_expected_line_count THEN
    IF EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_line_updates) AS u(budget_line_id uuid, amount text)
      LEFT JOIN public.budget_line bl
        ON bl.id = u.budget_line_id
        AND bl.savings_goal_id = p_goal_id
        AND bl.kind = 'saving'::public.transaction_kind
      LEFT JOIN public.monthly_budget mb
        ON mb.id = bl.budget_id AND mb.user_id = v_uid
      WHERE bl.id IS NULL OR mb.id IS NULL
    ) THEN
      RAISE EXCEPTION 'Plan line not linked' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_line_updates) AS u(budget_line_id uuid, amount text)
      JOIN public.budget_line bl ON bl.id = u.budget_line_id
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id AND mb.user_id = v_uid
      WHERE bl.savings_goal_id = p_goal_id
        AND bl.kind = 'saving'::public.transaction_kind
        AND bl.checked_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Plan line already checked' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_line_updates) AS u(budget_line_id uuid, amount text)
      JOIN public.budget_line bl ON bl.id = u.budget_line_id
      JOIN public.monthly_budget mb ON mb.id = bl.budget_id AND mb.user_id = v_uid
      WHERE bl.savings_goal_id = p_goal_id
        AND bl.kind = 'saving'::public.transaction_kind
        AND (mb.year * 12 + mb.month) < p_min_period_index
    ) THEN
      RAISE EXCEPTION 'Plan line in past period' USING ERRCODE = 'P0001';
    END IF;
    RAISE EXCEPTION 'Plan line not linked' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.savings_goal_plan_withdrawal w
  USING jsonb_to_recordset(p_plan_withdrawals)
    AS p(month integer, year integer, amount text)
  WHERE w.savings_goal_id = p_goal_id
    AND w.user_id = v_uid
    AND w.month = p.month
    AND w.year = p.year
    AND p.amount IS NULL;

  INSERT INTO public.savings_goal_plan_withdrawal (
    savings_goal_id, user_id, month, year, amount
  )
  SELECT p_goal_id, v_uid, p.month, p.year, p.amount
  FROM jsonb_to_recordset(p_plan_withdrawals)
    AS p(month integer, year integer, amount text)
  WHERE p.amount IS NOT NULL
  ON CONFLICT (savings_goal_id, year, month)
  DO UPDATE SET amount = EXCLUDED.amount, updated_at = now();

  RETURN QUERY
  SELECT bl.* FROM public.budget_line bl
  WHERE bl.id = ANY(v_updated_ids);
END;
$$;

ALTER FUNCTION "public"."apply_savings_goal_plan_core"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_savings_goal_plan_with_destinations"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb", "p_expected_revision" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  -- apply_savings_goal_plan holds this guard, but the destination core hands it
  -- '[]' and writes the withdrawals itself, so nothing below the use case
  -- checked the period. Same message as the legacy path: the backend maps it by
  -- exact string.
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month integer, year integer, amount text, destination text)
    WHERE p.month IS NULL
      OR p.year IS NULL
      OR p.month NOT BETWEEN 1 AND 12
      OR p.year NOT BETWEEN 1 AND 9999
      OR (p.year * 12 + p.month) < p_min_period_index
      OR (p.amount IS NOT NULL AND btrim(p.amount) = '')
  ) THEN
    RAISE EXCEPTION 'Plan line in past period' USING ERRCODE = 'P0001';
  END IF;

  -- Same order as apply_savings_goal_plan: the plan lock first, then the
  -- withdrawal lock and the goal row that lock_savings_goal_for_withdrawal
  -- takes.
  PERFORM pg_advisory_xact_lock(
    hashtext('apply_savings_goal_plan'),
    hashtext(p_goal_id::text)
  );
  PERFORM public.lock_savings_goal_for_withdrawal(
    p_goal_id, p_expected_revision
  );
  RETURN public.apply_savings_goal_plan_with_destinations_core(
    p_goal_id, p_min_period_index, p_line_updates, p_plan_withdrawals
  );
END;
$$;

ALTER FUNCTION "public"."apply_savings_goal_plan_with_destinations"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb", "p_expected_revision" bigint) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_savings_goal_plan_with_destinations_core"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb" DEFAULT '[]'::"jsonb", "p_plan_withdrawals" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_goal_name text;
  v_updated_lines jsonb := '[]'::jsonb;
  v_upserted_lines jsonb := '[]'::jsonb;
  v_touched_budget_ids uuid[] := '{}'::uuid[];
  v_affected_budget_ids uuid[] := '{}'::uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('apply_savings_goal_plan'),
    hashtext(p_goal_id::text)
  );

  SELECT sg.name INTO v_goal_name
  FROM public.savings_goal sg
  WHERE sg.id = p_goal_id AND sg.user_id = v_uid;

  IF v_goal_name IS NULL THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month integer, year integer, amount text, destination text)
    WHERE COALESCE(p.destination, 'goal_only') NOT IN ('goal_only', 'linked_income')
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal destination invalid' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month integer, year integer, amount text, destination text)
    GROUP BY p.month, p.year
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal period duplicated' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month integer, year integer, amount text, destination text)
    WHERE p.amount IS NOT NULL
      AND COALESCE(p.destination, 'goal_only') = 'linked_income'
      AND NOT EXISTS (
        SELECT 1 FROM public.monthly_budget mb
        WHERE mb.user_id = v_uid AND mb.month = p.month AND mb.year = p.year
      )
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal budget missing' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.budget_line bl
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    JOIN jsonb_to_recordset(p_plan_withdrawals)
      AS p(month integer, year integer, amount text, destination text)
      ON p.month = mb.month AND p.year = mb.year
    WHERE bl.source_savings_goal_id = p_goal_id
      AND bl.is_savings_goal_plan_adjustment
      AND (bl.checked_at IS NOT NULL OR EXISTS (
        SELECT 1 FROM public.transaction tx WHERE tx.budget_line_id = bl.id
      ))
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal already realized' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.budget_line managed
    JOIN public.monthly_budget mb ON mb.id = managed.budget_id
    JOIN jsonb_to_recordset(p_line_updates)
      AS u(budget_line_id uuid, amount text) ON true
    JOIN public.budget_line saving_line
      ON saving_line.id = u.budget_line_id AND saving_line.budget_id = mb.id
    WHERE managed.source_savings_goal_id = p_goal_id
      AND managed.is_savings_goal_plan_adjustment
      AND (managed.checked_at IS NOT NULL OR EXISTS (
        SELECT 1 FROM public.transaction tx WHERE tx.budget_line_id = managed.id
      ))
  ) THEN
    RAISE EXCEPTION 'Plan withdrawal already realized' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(applied)), '[]'::jsonb),
         COALESCE(array_agg(applied.budget_id), '{}'::uuid[])
  INTO v_updated_lines, v_affected_budget_ids
  FROM public.apply_savings_goal_plan(
    p_goal_id, p_min_period_index, p_line_updates, '[]'::jsonb
  ) applied;
  v_touched_budget_ids := v_touched_budget_ids || v_affected_budget_ids;

  -- A positive saving edit replaces only the plan-managed withdrawal for its
  -- period. Independent linked incomes remain untouched and can coexist.
  DELETE FROM public.savings_goal_plan_withdrawal w
  USING public.budget_line saving_line, public.monthly_budget mb,
        jsonb_to_recordset(p_line_updates) AS u(budget_line_id uuid, amount text)
  WHERE saving_line.id = u.budget_line_id
    AND mb.id = saving_line.budget_id
    AND w.savings_goal_id = p_goal_id
    AND w.user_id = v_uid
    AND w.month = mb.month
    AND w.year = mb.year;

  WITH deleted AS (
    DELETE FROM public.budget_line bl
    USING public.monthly_budget mb
    WHERE bl.budget_id = mb.id
      AND bl.source_savings_goal_id = p_goal_id
      AND bl.is_savings_goal_plan_adjustment
      AND mb.user_id = v_uid
      AND EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_line_updates)
          AS u(budget_line_id uuid, amount text)
        JOIN public.budget_line saving_line ON saving_line.id = u.budget_line_id
        WHERE saving_line.budget_id = mb.id
      )
    RETURNING bl.budget_id
  )
  SELECT COALESCE(array_agg(budget_id), '{}'::uuid[])
  INTO v_affected_budget_ids FROM deleted;
  v_touched_budget_ids := v_touched_budget_ids || v_affected_budget_ids;

  -- Every explicit withdrawal edit removes both old representations first.
  -- The chosen one is then inserted below in the same transaction.
  DELETE FROM public.savings_goal_plan_withdrawal w
  USING jsonb_to_recordset(p_plan_withdrawals)
    AS p(month integer, year integer, amount text, destination text)
  WHERE w.savings_goal_id = p_goal_id
    AND w.user_id = v_uid
    AND w.month = p.month
    AND w.year = p.year;

  WITH deleted AS (
    DELETE FROM public.budget_line bl
    USING public.monthly_budget mb,
          jsonb_to_recordset(p_plan_withdrawals)
            AS p(month integer, year integer, amount text, destination text)
    WHERE bl.budget_id = mb.id
      AND mb.user_id = v_uid
      AND bl.source_savings_goal_id = p_goal_id
      AND bl.is_savings_goal_plan_adjustment
      AND mb.month = p.month
      AND mb.year = p.year
    RETURNING bl.budget_id
  )
  SELECT COALESCE(array_agg(budget_id), '{}'::uuid[])
  INTO v_affected_budget_ids FROM deleted;
  v_touched_budget_ids := v_touched_budget_ids || v_affected_budget_ids;

  INSERT INTO public.savings_goal_plan_withdrawal (
    savings_goal_id, user_id, month, year, amount
  )
  SELECT p_goal_id, v_uid, p.month, p.year, p.amount
  FROM jsonb_to_recordset(p_plan_withdrawals)
    AS p(month integer, year integer, amount text, destination text)
  WHERE p.amount IS NOT NULL
    AND COALESCE(p.destination, 'goal_only') = 'goal_only'
  ON CONFLICT (savings_goal_id, year, month)
  DO UPDATE SET amount = EXCLUDED.amount, updated_at = now();

  WITH upserted AS (
    INSERT INTO public.budget_line (
      budget_id, name, amount, kind, recurrence, source_savings_goal_id,
      source_savings_goal_name, is_manually_adjusted,
      is_savings_goal_plan_adjustment
    )
    SELECT mb.id, 'Retrait — ' || v_goal_name, p.amount,
           'income'::public.transaction_kind,
           'one_off'::public.transaction_recurrence,
           p_goal_id, v_goal_name, true, true
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS p(month integer, year integer, amount text, destination text)
    JOIN public.monthly_budget mb
      ON mb.user_id = v_uid AND mb.month = p.month AND mb.year = p.year
    WHERE p.amount IS NOT NULL
      AND COALESCE(p.destination, 'goal_only') = 'linked_income'
    ON CONFLICT (source_savings_goal_id, budget_id)
      WHERE is_savings_goal_plan_adjustment
    DO UPDATE SET amount = EXCLUDED.amount,
                  name = EXCLUDED.name,
                  updated_at = now()
    RETURNING *
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(upserted)), '[]'::jsonb),
         COALESCE(array_agg(upserted.budget_id), '{}'::uuid[])
  INTO v_upserted_lines, v_affected_budget_ids
  FROM upserted;
  v_updated_lines := v_updated_lines || v_upserted_lines;
  v_touched_budget_ids := v_touched_budget_ids || v_affected_budget_ids;

  RETURN jsonb_build_object(
    'updated_lines', v_updated_lines,
    'touched_budget_ids', to_jsonb(ARRAY(
      SELECT DISTINCT budget_id
      FROM unnest(v_touched_budget_ids) AS budget_id
    ))
  );
END;
$$;

ALTER FUNCTION "public"."apply_savings_goal_plan_with_destinations_core"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_template_line_operations"("template_id" "uuid", "budget_ids" "uuid"[] DEFAULT ARRAY[]::"uuid"[], "delete_ids" "uuid"[] DEFAULT ARRAY[]::"uuid"[], "updated_lines" "jsonb" DEFAULT '[]'::"jsonb", "created_lines" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "uuid"[]
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_template_id uuid := template_id;
  v_budget_ids uuid[] := COALESCE(budget_ids, ARRAY[]::uuid[]);
  v_delete_ids uuid[] := COALESCE(delete_ids, ARRAY[]::uuid[]);
  v_updated_lines jsonb := COALESCE(updated_lines, '[]'::jsonb);
  v_created_lines jsonb := COALESCE(created_lines, '[]'::jsonb);
  v_impacted uuid[] := ARRAY[]::uuid[];
  v_new_ids uuid[];
  v_update record;
  v_create record;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.template t
    WHERE t.id = v_template_id
      AND t.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Template % not found or access denied', v_template_id
      USING ERRCODE = 'P0001';
  END IF;

  -- PUL-272: cross-tenant write guard. SECURITY DEFINER bypasses RLS, so budget
  -- ownership must be enforced explicitly here — template ownership above does
  -- NOT imply the caller owns the budgets in budget_ids. Every budget must
  -- belong to the caller; otherwise an authenticated user could pass another
  -- user's budget_id (direct PostgREST call) and inject/mutate their budget_line
  -- rows. unnest of an empty array yields no rows, so the template-only path
  -- (no propagation) passes unaffected.
  IF EXISTS (
    SELECT 1
    FROM unnest(v_budget_ids) AS b(id)
    LEFT JOIN public.monthly_budget mb
      ON mb.id = b.id AND mb.user_id = (SELECT auth.uid())
    WHERE mb.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Budget access denied'
      USING ERRCODE = 'P0001';
  END IF;

  -- 1. UPDATE template_line rows from updated_lines payload (partial patch
  --    semantics — only fields present in the JSONB are written).
  --    Restrict to lines belonging to this template (defense in depth on top
  --    of RLS — the function runs SECURITY DEFINER so RLS is bypassed).
  FOR v_update IN
    SELECT line FROM jsonb_array_elements(v_updated_lines) AS line
  LOOP
    UPDATE public.template_line tl
    SET
      name = CASE
        WHEN v_update.line ? 'name'
        THEN v_update.line->>'name'
        ELSE tl.name
      END,
      amount = CASE
        WHEN v_update.line ? 'amount'
        THEN v_update.line->>'amount'
        ELSE tl.amount
      END,
      kind = CASE
        WHEN v_update.line ? 'kind'
        THEN (v_update.line->>'kind')::public.transaction_kind
        ELSE tl.kind
      END,
      recurrence = CASE
        WHEN v_update.line ? 'recurrence'
        THEN (v_update.line->>'recurrence')::public.transaction_recurrence
        ELSE tl.recurrence
      END,
      savings_goal_id = CASE
        WHEN v_update.line ? 'savings_goal_id'
        THEN (v_update.line->>'savings_goal_id')::uuid
        ELSE tl.savings_goal_id
      END,
      asset_id = CASE
        WHEN v_update.line ? 'asset_id'
        THEN (v_update.line->>'asset_id')::uuid
        ELSE tl.asset_id
      END,
      account_id = CASE
        WHEN v_update.line ? 'account_id'
        THEN (v_update.line->>'account_id')::uuid
        ELSE tl.account_id
      END,
      original_amount = CASE
        WHEN v_update.line ? 'original_amount'
        THEN v_update.line->>'original_amount'
        ELSE tl.original_amount
      END,
      original_currency = CASE
        WHEN v_update.line ? 'original_currency'
        THEN v_update.line->>'original_currency'
        ELSE tl.original_currency
      END,
      target_currency = CASE
        WHEN v_update.line ? 'target_currency'
        THEN v_update.line->>'target_currency'
        ELSE tl.target_currency
      END,
      exchange_rate = CASE
        WHEN v_update.line ? 'exchange_rate'
        THEN CASE
          WHEN (v_update.line->>'exchange_rate') IS NULL
            OR (v_update.line->>'exchange_rate') = ''
          THEN NULL
          ELSE (v_update.line->>'exchange_rate')::numeric
        END
        ELSE tl.exchange_rate
      END,
      description = CASE
        WHEN v_update.line ? 'description'
        THEN v_update.line->>'description'
        ELSE tl.description
      END,
      updated_at = NOW()
    WHERE tl.id = (v_update.line->>'id')::uuid
      AND tl.template_id = v_template_id;
  END LOOP;

  -- 2. INSERT template_line rows from created_lines payload. Caller-supplied
  --    `id` is used so the subsequent budget-line propagation can join on it.
  FOR v_create IN
    SELECT
      (line->>'id')::uuid AS id,
      line->>'name' AS name,
      line->>'amount' AS amount,
      (line->>'kind')::public.transaction_kind AS kind,
      (line->>'recurrence')::public.transaction_recurrence AS recurrence,
      (line->>'savings_goal_id')::uuid AS savings_goal_id,
      (line->>'asset_id')::uuid AS asset_id,
      (line->>'account_id')::uuid AS account_id,
      line->>'original_amount' AS original_amount,
      line->>'original_currency' AS original_currency,
      line->>'target_currency' AS target_currency,
      line->>'description' AS description,
      CASE
        WHEN (line->>'exchange_rate') IS NULL
          OR (line->>'exchange_rate') = ''
        THEN NULL
        ELSE (line->>'exchange_rate')::numeric
      END AS exchange_rate
    FROM jsonb_array_elements(v_created_lines) AS line
  LOOP
    INSERT INTO public.template_line (
      id, template_id, name, amount, kind, recurrence, savings_goal_id,
      asset_id, account_id,
      original_amount, original_currency, target_currency, exchange_rate,
      description
    ) VALUES (
      v_create.id, v_template_id, v_create.name, v_create.amount,
      v_create.kind, v_create.recurrence, v_create.savings_goal_id,
      v_create.asset_id, v_create.account_id,
      v_create.original_amount, v_create.original_currency,
      v_create.target_currency, v_create.exchange_rate,
      v_create.description
    );
  END LOOP;

  -- 3. Propagate to budget_line when caller passed at least one budget.
  IF COALESCE(array_length(v_budget_ids, 1), 0) > 0 THEN

    IF COALESCE(array_length(v_delete_ids, 1), 0) > 0 THEN
      WITH deleted_budget_lines AS (
        DELETE FROM public.budget_line bl
        WHERE bl.template_line_id = ANY(v_delete_ids)
          AND bl.is_manually_adjusted = false
          AND bl.budget_id = ANY(v_budget_ids)
        RETURNING bl.budget_id
      )
      SELECT COALESCE(array_agg(DISTINCT budget_id), ARRAY[]::uuid[])
      INTO v_new_ids
      FROM deleted_budget_lines;

      IF v_new_ids IS NOT NULL THEN
        v_impacted := array_cat(v_impacted, v_new_ids);
      END IF;
    END IF;

    FOR v_update IN
      SELECT
        line,
        COALESCE(
          ARRAY(
            SELECT excluded_budget_id::uuid
            FROM jsonb_array_elements_text(
              COALESCE(line->'excluded_budget_ids', '[]'::jsonb)
            ) AS excluded_budget_id
          ),
          ARRAY[]::uuid[]
        ) AS excluded_budget_ids
      FROM jsonb_array_elements(v_updated_lines) AS line
    LOOP
      WITH updated_budget_lines AS (
        UPDATE public.budget_line bl
        SET
          name = CASE
            WHEN v_update.line ? 'name'
            THEN v_update.line->>'name'
            ELSE bl.name
          END,
          amount = CASE
            WHEN v_update.line ? 'amount'
            THEN v_update.line->>'amount'
            ELSE bl.amount
          END,
          kind = CASE
            WHEN v_update.line ? 'kind'
            THEN (v_update.line->>'kind')::public.transaction_kind
            ELSE bl.kind
          END,
          recurrence = CASE
            WHEN v_update.line ? 'recurrence'
            THEN (v_update.line->>'recurrence')::public.transaction_recurrence
            ELSE bl.recurrence
          END,
          savings_goal_id = CASE
            WHEN v_update.line ? 'savings_goal_id'
              AND NOT (bl.budget_id = ANY(v_update.excluded_budget_ids))
            THEN (v_update.line->>'savings_goal_id')::uuid
            ELSE bl.savings_goal_id
          END,
          asset_id = CASE
            WHEN v_update.line ? 'asset_id'
            THEN (v_update.line->>'asset_id')::uuid
            ELSE bl.asset_id
          END,
          account_id = CASE
            WHEN v_update.line ? 'account_id'
            THEN (v_update.line->>'account_id')::uuid
            ELSE bl.account_id
          END,
          original_amount = CASE
            WHEN v_update.line ? 'original_amount'
            THEN v_update.line->>'original_amount'
            ELSE bl.original_amount
          END,
          original_currency = CASE
            WHEN v_update.line ? 'original_currency'
            THEN v_update.line->>'original_currency'
            ELSE bl.original_currency
          END,
          target_currency = CASE
            WHEN v_update.line ? 'target_currency'
            THEN v_update.line->>'target_currency'
            ELSE bl.target_currency
          END,
          exchange_rate = CASE
            WHEN v_update.line ? 'exchange_rate'
            THEN CASE
              WHEN (v_update.line->>'exchange_rate') IS NULL
                OR (v_update.line->>'exchange_rate') = ''
              THEN NULL
              ELSE (v_update.line->>'exchange_rate')::numeric
            END
            ELSE bl.exchange_rate
          END,
          updated_at = NOW()
        WHERE bl.template_line_id = (v_update.line->>'id')::uuid
          AND bl.is_manually_adjusted = false
          AND bl.budget_id = ANY(v_budget_ids)
        RETURNING bl.budget_id
      )
      SELECT COALESCE(array_agg(DISTINCT budget_id), ARRAY[]::uuid[])
      INTO v_new_ids
      FROM updated_budget_lines;

      IF v_new_ids IS NOT NULL THEN
        v_impacted := array_cat(v_impacted, v_new_ids);
      END IF;
    END LOOP;

    FOR v_create IN
      SELECT
        (line->>'id')::uuid AS id,
        line->>'name' AS name,
        line->>'amount' AS amount,
        (line->>'kind')::public.transaction_kind AS kind,
        (line->>'recurrence')::public.transaction_recurrence AS recurrence,
        (line->>'savings_goal_id')::uuid AS savings_goal_id,
        (line->>'asset_id')::uuid AS asset_id,
        (line->>'account_id')::uuid AS account_id,
        line->>'original_amount' AS original_amount,
        line->>'original_currency' AS original_currency,
        line->>'target_currency' AS target_currency,
        CASE
          WHEN (line->>'exchange_rate') IS NULL
            OR (line->>'exchange_rate') = ''
          THEN NULL
          ELSE (line->>'exchange_rate')::numeric
        END AS exchange_rate,
        COALESCE(
          ARRAY(
            SELECT excluded_budget_id::uuid
            FROM jsonb_array_elements_text(
              COALESCE(line->'excluded_budget_ids', '[]'::jsonb)
            ) AS excluded_budget_id
          ),
          ARRAY[]::uuid[]
        ) AS excluded_budget_ids
      FROM jsonb_array_elements(v_created_lines) AS line
    LOOP
      WITH inserted_budget_lines AS (
        INSERT INTO public.budget_line (
          budget_id,
          template_line_id,
          name,
          amount,
          recurrence,
          is_manually_adjusted,
          kind,
          savings_goal_id,
          asset_id,
          account_id,
          original_amount,
          original_currency,
          target_currency,
          exchange_rate,
          created_at,
          updated_at
        )
        SELECT
          bid,
          v_create.id,
          v_create.name,
          v_create.amount,
          v_create.recurrence,
          false,
          v_create.kind,
          v_create.savings_goal_id,
          v_create.asset_id,
          v_create.account_id,
          v_create.original_amount,
          v_create.original_currency,
          v_create.target_currency,
          v_create.exchange_rate,
          NOW(),
          NOW()
        FROM unnest(v_budget_ids) AS bid
        WHERE NOT (bid = ANY(v_create.excluded_budget_ids))
        RETURNING budget_id
      )
      SELECT COALESCE(array_agg(DISTINCT budget_id), ARRAY[]::uuid[])
      INTO v_new_ids
      FROM inserted_budget_lines;

      IF v_new_ids IS NOT NULL THEN
        v_impacted := array_cat(v_impacted, v_new_ids);
      END IF;
    END LOOP;

  END IF;

  -- 4. DELETE template_line rows last so budget-line propagation step 3
  --    could still observe them via the FK chain.
  IF COALESCE(array_length(v_delete_ids, 1), 0) > 0 THEN
    DELETE FROM public.template_line tl
    WHERE tl.template_id = v_template_id
      AND tl.id = ANY(v_delete_ids);
  END IF;

  RETURN (
    SELECT COALESCE(array_agg(DISTINCT budget_id), ARRAY[]::uuid[])
    FROM (
      SELECT DISTINCT unnest(v_impacted) AS budget_id
    ) aggregated
  );
END;
$$;

ALTER FUNCTION "public"."apply_template_line_operations"("template_id" "uuid", "budget_ids" "uuid"[], "delete_ids" "uuid"[], "updated_lines" "jsonb", "created_lines" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."apply_template_line_operations_with_tags"("p_template_id" "uuid", "p_budget_ids" "uuid"[] DEFAULT ARRAY[]::"uuid"[], "p_delete_ids" "uuid"[] DEFAULT ARRAY[]::"uuid"[], "p_updated_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_created_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_line_tag_pairs" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "uuid"[]
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  affected_budget_ids uuid[];
BEGIN
  affected_budget_ids := public.apply_template_line_operations(
    template_id => p_template_id,
    budget_ids => COALESCE(p_budget_ids, ARRAY[]::uuid[]),
    delete_ids => COALESCE(p_delete_ids, ARRAY[]::uuid[]),
    updated_lines => COALESCE(p_updated_lines, '[]'::jsonb),
    created_lines => COALESCE(p_created_lines, '[]'::jsonb)
  );

  PERFORM public.bulk_replace_template_line_tags_and_sync(
    COALESCE(p_line_tag_pairs, '[]'::jsonb),
    COALESCE(p_budget_ids, ARRAY[]::uuid[])
  );

  RETURN affected_budget_ids;
END;
$$;

ALTER FUNCTION "public"."apply_template_line_operations_with_tags"("p_template_id" "uuid", "p_budget_ids" "uuid"[], "p_delete_ids" "uuid"[], "p_updated_lines" "jsonb", "p_created_lines" "jsonb", "p_line_tag_pairs" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."assert_savings_goal_withdrawal_tags"("p_tag_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_tag_ids IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_tag_ids) AS requested(tag_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.tag t
      WHERE t.id = requested.tag_id AND t.user_id = (SELECT auth.uid())
    )
  ) THEN
    RAISE EXCEPTION 'Tag access denied' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

ALTER FUNCTION "public"."assert_savings_goal_withdrawal_tags"("p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."bulk_replace_template_line_tags_and_sync"("p_line_tag_pairs" "jsonb", "p_budget_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
  line_pair record;
  template_line_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  FOR line_pair IN
    SELECT *
    FROM jsonb_to_recordset(p_line_tag_pairs)
      AS x(template_line_id uuid, tag_ids uuid[])
  LOOP
    DELETE FROM template_line_tag
    WHERE template_line_id = line_pair.template_line_id;

    INSERT INTO template_line_tag (template_line_id, tag_id)
    SELECT line_pair.template_line_id, tag_id
    FROM unnest(line_pair.tag_ids) AS tag_id;

    template_line_ids := array_append(
      template_line_ids,
      line_pair.template_line_id
    );
  END LOOP;

  IF cardinality(template_line_ids) > 0 AND cardinality(p_budget_ids) > 0 THEN
    DELETE FROM budget_line_tag blt
    USING budget_line bl
    WHERE blt.budget_line_id = bl.id
      AND bl.template_line_id = ANY(template_line_ids)
      AND bl.budget_id = ANY(p_budget_ids)
      AND bl.is_manually_adjusted = false;

    INSERT INTO budget_line_tag (budget_line_id, tag_id)
    SELECT bl.id, tlt.tag_id
    FROM budget_line bl
    JOIN template_line_tag tlt ON tlt.template_line_id = bl.template_line_id
    WHERE bl.template_line_id = ANY(template_line_ids)
      AND bl.budget_id = ANY(p_budget_ids)
      AND bl.is_manually_adjusted = false
    ON CONFLICT DO NOTHING;
  END IF;
END;
$$;

ALTER FUNCTION "public"."bulk_replace_template_line_tags_and_sync"("p_line_tag_pairs" "jsonb", "p_budget_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."bump_own_savings_goal_balance_revision"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NEW.initial_amount IS DISTINCT FROM OLD.initial_amount
    OR NEW.start_date IS DISTINCT FROM OLD.start_date
  THEN
    NEW.balance_revision := OLD.balance_revision + 1;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."bump_own_savings_goal_balance_revision"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."bump_savings_goal_balance_revision"("p_goal_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  UPDATE public.savings_goal
  SET balance_revision = balance_revision + 1
  WHERE id = ANY(
    SELECT DISTINCT goal_id
    FROM unnest(p_goal_ids) AS goal_id
    WHERE goal_id IS NOT NULL
  );
$$;

ALTER FUNCTION "public"."bump_savings_goal_balance_revision"("p_goal_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."bump_savings_goal_revision_from_budget_line"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_goal_ids uuid[] := '{}'::uuid[];
BEGIN
  -- The trigger sits on one of the most written tables of the app and almost
  -- no row reaches a goal. In a row-level trigger the absent record reads as
  -- NULL, so this one test covers insert, update and delete alike.
  IF OLD.savings_goal_id IS NULL AND NEW.savings_goal_id IS NULL
    AND OLD.source_savings_goal_id IS NULL
    AND NEW.source_savings_goal_id IS NULL
  THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    v_goal_ids := v_goal_ids || OLD.savings_goal_id || OLD.source_savings_goal_id;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    v_goal_ids := v_goal_ids || NEW.savings_goal_id || NEW.source_savings_goal_id;
  END IF;

  PERFORM public.bump_savings_goal_balance_revision(v_goal_ids);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."bump_savings_goal_revision_from_budget_line"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."bump_savings_goal_revision_from_plan_withdrawal"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_goal_ids uuid[] := '{}'::uuid[];
BEGIN
  IF TG_OP <> 'INSERT' THEN
    v_goal_ids := v_goal_ids || OLD.savings_goal_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_goal_ids := v_goal_ids || NEW.savings_goal_id;
  END IF;
  PERFORM public.bump_savings_goal_balance_revision(v_goal_ids);
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

ALTER FUNCTION "public"."bump_savings_goal_revision_from_plan_withdrawal"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."bump_savings_goal_revision_from_transaction"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_goal_ids uuid[] := '{}'::uuid[];
BEGIN
  -- Same reasoning as the forecast trigger, and it matters more here: without
  -- this test every ordinary transaction write would read a forecast row and
  -- then take the goal row, in the opposite lock order from the goal RPCs.
  IF OLD.source_savings_goal_id IS NULL
    AND NEW.source_savings_goal_id IS NULL
    AND OLD.budget_line_id IS NULL
    AND NEW.budget_line_id IS NULL
  THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    v_goal_ids := v_goal_ids || OLD.source_savings_goal_id || (
      SELECT bl.savings_goal_id
      FROM public.budget_line bl
      WHERE bl.id = OLD.budget_line_id
    );
  END IF;

  IF TG_OP <> 'DELETE' THEN
    v_goal_ids := v_goal_ids || NEW.source_savings_goal_id || (
      SELECT bl.savings_goal_id
      FROM public.budget_line bl
      WHERE bl.id = NEW.budget_line_id
    );
  END IF;

  PERFORM public.bump_savings_goal_balance_revision(v_goal_ids);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."bump_savings_goal_revision_from_transaction"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."carry_account_to_freed_transactions"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.transaction t
  SET account_id = OLD.account_id
  WHERE t.budget_line_id = OLD.id
    AND EXISTS (
      SELECT 1
      FROM public.asset a
      JOIN public.monthly_budget mb ON mb.user_id = a.user_id
      WHERE a.id = OLD.account_id
        AND mb.id = OLD.budget_id
    );
  RETURN OLD;
END;
$$;

ALTER FUNCTION "public"."carry_account_to_freed_transactions"() OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."transaction" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "budget_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "transaction_date" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "kind" "public"."transaction_kind" NOT NULL,
    "budget_line_id" "uuid",
    "checked_at" timestamp with time zone,
    "amount" "text",
    "original_amount" "text",
    "original_currency" character varying(3),
    "target_currency" character varying(3),
    "exchange_rate" numeric(18,8),
    "source_savings_goal_id" "uuid",
    "source_savings_goal_name" "text",
    "import_fingerprint" "text",
    "account_id" "uuid",
    CONSTRAINT "fx_metadata_coherent" CHECK (((("target_currency" IS NULL) AND ("original_amount" IS NULL) AND ("original_currency" IS NULL) AND ("exchange_rate" IS NULL)) OR (("target_currency" IS NOT NULL) AND ("original_currency" IS NULL) AND ("original_amount" IS NULL) AND ("exchange_rate" IS NULL)) OR (("target_currency" IS NOT NULL) AND ("original_currency" IS NOT NULL) AND ("original_amount" IS NOT NULL) AND ("exchange_rate" IS NOT NULL) AND (("original_currency")::"text" <> ("target_currency")::"text")))),
    CONSTRAINT "transaction_source_savings_goal_income" CHECK ((("source_savings_goal_name" IS NULL) OR ("kind" = 'income'::"public"."transaction_kind"))),
    CONSTRAINT "transaction_source_savings_goal_name_not_blank" CHECK ((("source_savings_goal_name" IS NULL) OR ("btrim"("source_savings_goal_name") <> ''::"text"))),
    CONSTRAINT "transaction_source_savings_goal_snapshot" CHECK ((("source_savings_goal_id" IS NULL) OR ("source_savings_goal_name" IS NOT NULL)))
);

ALTER TABLE "public"."transaction" OWNER TO "postgres";

COMMENT ON COLUMN "public"."transaction"."budget_line_id" IS 'Optional reference to the budget line this transaction is allocated to. NULL for free (unallocated) transactions.';

COMMENT ON COLUMN "public"."transaction"."checked_at" IS 'Timestamp when the transaction was marked as checked/verified. NULL means not checked.';

COMMENT ON COLUMN "public"."transaction"."import_fingerprint" IS 'PUL-25: HMAC-SHA256 hex of the bank operation identity (per-user server key). NULL for manual entries.';

CREATE OR REPLACE FUNCTION "public"."check_unchecked_transactions"("p_budget_line_id" "uuid") RETURNS SETOF "public"."transaction"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.budget_line bl
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    WHERE bl.id = p_budget_line_id
      AND mb.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Budget line not found or access denied';
  END IF;

  RETURN QUERY
  UPDATE public.transaction
  SET checked_at = v_now, updated_at = v_now
  WHERE budget_line_id = p_budget_line_id
    AND checked_at IS NULL
  RETURNING *;
END;
$$;

ALTER FUNCTION "public"."check_unchecked_transactions"("p_budget_line_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."clear_budget_line_plan_adjustment_marker"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  -- budget_line_plan_adjustment_shape states the invariant; this keeps it
  -- satisfiable. A row that leaves the shape is no longer the plan's
  -- representation of anything -- the goal is gone, or the user turned the line
  -- into their own -- so the plan stops claiming it instead of the write
  -- failing.
  --
  -- The CHECK also demands savings_goal_id IS NULL, and this deliberately does
  -- not test it. A BEFORE trigger sees an intermediate NEW, the CHECK sees the
  -- final row, and enforce_savings_goal_line_link -- which runs after this one
  -- by name order -- nulls savings_goal_id for anything that is not a saving.
  -- Reading it here would destroy the marker over a value the row never keeps:
  -- a PATCH carrying only savingsGoalId stores a byte-identical row, and the
  -- plan would stop recognising its own representation and write a second one.
  -- Nothing is lost by omitting it, because a marked row is an income, so that
  -- same sibling guarantees its savings_goal_id ends up null. Of every BEFORE
  -- trigger on this table, that sibling is the only one that assigns to a
  -- column read below.
  IF NEW.is_savings_goal_plan_adjustment AND (
    NEW.source_savings_goal_id IS NULL
    OR NEW.kind <> 'income'::public.transaction_kind
    OR NEW.recurrence <> 'one_off'::public.transaction_recurrence
  ) THEN
    NEW.is_savings_goal_plan_adjustment := false;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."clear_budget_line_plan_adjustment_marker"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."clear_default_account_on_archive"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  DELETE FROM public.user_default_account d
  WHERE d.asset_id = NEW.id
    AND d.user_id = NEW.user_id;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."clear_default_account_on_archive"() OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asset" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "category_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "currency" "text" NOT NULL,
    "direction" "text" NOT NULL,
    "in_pulpe" boolean DEFAULT false NOT NULL,
    "archived_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "suggestion_dismissed_at" timestamp with time zone,
    CONSTRAINT "asset_currency_check" CHECK (("currency" = ANY (ARRAY['CHF'::"text", 'EUR'::"text"]))),
    CONSTRAINT "asset_direction_check" CHECK (("direction" = ANY (ARRAY['own'::"text", 'owe'::"text"]))),
    CONSTRAINT "asset_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 100)))
);

ALTER TABLE "public"."asset" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_asset_with_first_snapshot"("p_category_id" "uuid", "p_name" "text", "p_currency" "text", "p_direction" "text", "p_in_pulpe" boolean, "p_value" "text") RETURNS "public"."asset"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_asset public.asset;
BEGIN
  INSERT INTO public.asset (user_id, category_id, name, currency, direction, in_pulpe)
  VALUES ((SELECT auth.uid()), p_category_id, p_name, p_currency, p_direction, p_in_pulpe)
  RETURNING * INTO v_asset;

  INSERT INTO public.asset_snapshot (user_id, asset_id, value)
  VALUES (v_asset.user_id, v_asset.id, p_value);

  RETURN v_asset;
END;
$$;

ALTER FUNCTION "public"."create_asset_with_first_snapshot"("p_category_id" "uuid", "p_name" "text", "p_currency" "text", "p_direction" "text", "p_in_pulpe" boolean, "p_value" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_budget_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_month" integer, "p_year" integer, "p_description" "text", "p_excluded_savings_goal_ids" "uuid"[] DEFAULT '{}'::"uuid"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  new_budget_id uuid;
  new_budget_line_id uuid;
  template_record record;
  template_line_record record;
  budget_line_count integer := 0;
  excluded_goal_ids uuid[] := COALESCE(p_excluded_savings_goal_ids, '{}'::uuid[]);
BEGIN
  SELECT id, user_id, name INTO template_record
  FROM public.template
  WHERE id = p_template_id
    AND user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template not found or access denied';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.monthly_budget
    WHERE user_id = p_user_id
      AND month = p_month
      AND year = p_year
  ) THEN
    RAISE EXCEPTION 'Budget already exists for this period';
  END IF;

  INSERT INTO public.monthly_budget (user_id, template_id, month, year, description)
  VALUES (p_user_id, p_template_id, p_month, p_year, p_description)
  RETURNING id INTO new_budget_id;

  FOR template_line_record IN
    SELECT tl.id, tl.amount, tl.kind, tl.recurrence, tl.name, tl.description,
           tl.savings_goal_id, tl.asset_id, tl.account_id,
           tl.original_amount, tl.original_currency, tl.target_currency, tl.exchange_rate
    FROM public.template_line tl
    LEFT JOIN public.savings_goal sg ON sg.id = tl.savings_goal_id
    WHERE tl.template_id = p_template_id
      AND (
        tl.savings_goal_id IS NULL
        OR (
          sg.status = 'ACTIVE'
          AND NOT (tl.savings_goal_id = ANY(excluded_goal_ids))
        )
      )
    ORDER BY tl.created_at
  LOOP
    INSERT INTO public.budget_line (
      budget_id, template_line_id, amount, kind, recurrence, name, savings_goal_id,
      asset_id, account_id, original_amount, original_currency, target_currency, exchange_rate
    ) VALUES (
      new_budget_id,
      template_line_record.id,
      template_line_record.amount,
      template_line_record.kind,
      template_line_record.recurrence,
      template_line_record.name,
      template_line_record.savings_goal_id,
      template_line_record.asset_id,
      template_line_record.account_id,
      template_line_record.original_amount,
      template_line_record.original_currency,
      template_line_record.target_currency,
      template_line_record.exchange_rate
    )
    RETURNING id INTO new_budget_line_id;

    INSERT INTO public.budget_line_tag (budget_line_id, tag_id)
    SELECT new_budget_line_id, tlt.tag_id
    FROM public.template_line_tag tlt
    WHERE tlt.template_line_id = template_line_record.id;

    budget_line_count := budget_line_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'budget', (
      SELECT to_jsonb(b.*)
      FROM public.monthly_budget b
      WHERE b.id = new_budget_id
    ),
    'budget_lines_created', budget_line_count,
    'template_name', template_record.name
  );
END;
$$;

ALTER FUNCTION "public"."create_budget_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_month" integer, "p_year" integer, "p_description" "text", "p_excluded_savings_goal_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_budget_lines_spread"("p_spread_group_id" "uuid", "p_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_source_budget_line_id" "uuid" DEFAULT NULL::"uuid", "p_source_transaction_id" "uuid" DEFAULT NULL::"uuid") RETURNS SETOF "public"."budget_line"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_deleted_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  -- Idempotency guard (PUL-17). Serialize same-key callers, then reject a group
  -- that already exists so a retry replays instead of inserting a duplicate. The
  -- advisory lock is namespaced to this function and released at transaction end.
  PERFORM pg_advisory_xact_lock(
    hashtext('create_budget_lines_spread'),
    hashtext(p_spread_group_id::text)
  );
  IF EXISTS (
    SELECT 1 FROM public.budget_line WHERE spread_group_id = p_spread_group_id
  ) THEN
    RAISE EXCEPTION 'Spread group already exists' USING ERRCODE = 'P0001';
  END IF;

  IF num_nonnulls(p_source_budget_line_id, p_source_transaction_id) > 1 THEN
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

  -- Defense in depth: a source-backed spread with no target lines would delete
  -- the source then insert nothing. The use case guards this; the RPC must too.
  IF num_nonnulls(p_source_budget_line_id, p_source_transaction_id) = 1
     AND jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Spread source provided with no target lines'
      USING ERRCODE = 'P0001';
  END IF;

  -- Consume the source before INSERT. Concurrent calls serialize on DELETE;
  -- only the first can observe ROW_COUNT = 1 and proceed to the fan-out.
  IF p_source_budget_line_id IS NOT NULL THEN
    DELETE FROM public.budget_line bl
    WHERE bl.id = p_source_budget_line_id
      AND EXISTS (
        SELECT 1
        FROM public.monthly_budget mb
        WHERE mb.id = bl.budget_id AND mb.user_id = v_uid
      );
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    IF v_deleted_count <> 1 THEN
      RAISE EXCEPTION 'Spread source unavailable' USING ERRCODE = 'P0001';
    END IF;
  ELSIF p_source_transaction_id IS NOT NULL THEN
    DELETE FROM public.transaction t
    WHERE t.id = p_source_transaction_id
      AND EXISTS (
        SELECT 1
        FROM public.monthly_budget mb
        WHERE mb.id = t.budget_id AND mb.user_id = v_uid
      );
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    IF v_deleted_count <> 1 THEN
      RAISE EXCEPTION 'Spread source unavailable' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN QUERY
  INSERT INTO public.budget_line (
    budget_id,
    name,
    amount,
    kind,
    recurrence,
    spread_group_id,
    savings_goal_id,
    asset_id,
    account_id,
    original_amount,
    original_currency,
    target_currency,
    exchange_rate,
    is_manually_adjusted,
    created_at,
    updated_at
  )
  SELECT
    l.budget_id,
    l.name,
    l.amount,
    l.kind::public.transaction_kind,
    l.recurrence::public.transaction_recurrence,
    p_spread_group_id,
    l.savings_goal_id,
    l.asset_id,
    l.account_id,
    l.original_amount,
    l.original_currency,
    l.target_currency,
    CASE
      WHEN l.exchange_rate IS NULL OR l.exchange_rate = '' THEN NULL
      ELSE l.exchange_rate::numeric
    END,
    false,
    NOW(),
    NOW()
  FROM jsonb_to_recordset(p_lines) AS l(
    budget_id uuid,
    name text,
    amount text,
    kind text,
    recurrence text,
    savings_goal_id uuid,
    asset_id uuid,
    account_id uuid,
    original_amount text,
    original_currency text,
    target_currency text,
    exchange_rate text
  )
  RETURNING *;
END;
$$;

ALTER FUNCTION "public"."create_budget_lines_spread"("p_spread_group_id" "uuid", "p_lines" "jsonb", "p_source_budget_line_id" "uuid", "p_source_transaction_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_periods" "jsonb", "p_excluded_savings_goal_ids_by_period" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_period record;
  v_excluded_goal_ids uuid[];
  v_leaf_result jsonb;
  v_budgets jsonb := '[]'::jsonb;
BEGIN
  IF p_user_id IS NULL
    OR (
      auth.uid() IS DISTINCT FROM p_user_id
      AND current_user <> 'service_role'
    )
  THEN
    RAISE EXCEPTION 'User access denied';
  END IF;

  IF jsonb_typeof(p_periods) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_periods) NOT BETWEEN 1 AND 36
  THEN
    RAISE EXCEPTION 'Invalid budget periods';
  END IF;

  IF jsonb_typeof(COALESCE(p_excluded_savings_goal_ids_by_period, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'Invalid savings goal exclusions';
  END IF;

  -- Same key as generate_budgets_from_template: both materialize a user's
  -- months, so they wait for each other instead of racing on a period.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('generate_budgets:' || p_user_id::text, 0)
  );

  FOR v_period IN
    SELECT
      (period ->> 'month')::integer AS month,
      (period ->> 'year')::integer AS year,
      period ->> 'description' AS description
    FROM jsonb_array_elements(p_periods) WITH ORDINALITY AS t(period, position)
    ORDER BY position
  LOOP
    SELECT COALESCE(array_agg(value::uuid), '{}'::uuid[])
    INTO v_excluded_goal_ids
    FROM jsonb_array_elements_text(
      COALESCE(
        p_excluded_savings_goal_ids_by_period
          -> (v_period.month || '/' || v_period.year),
        '[]'::jsonb
      )
    ) AS value;

    v_leaf_result := public.create_budget_from_template(
      p_user_id := p_user_id,
      p_template_id := p_template_id,
      p_month := v_period.month,
      p_year := v_period.year,
      p_description := v_period.description,
      p_excluded_savings_goal_ids := v_excluded_goal_ids
    );
    v_budgets := v_budgets || jsonb_build_array(v_leaf_result -> 'budget');
  END LOOP;

  RETURN jsonb_build_object('budgets', v_budgets);
END;
$$;

ALTER FUNCTION "public"."create_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_periods" "jsonb", "p_excluded_savings_goal_ids_by_period" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_savings_goal_withdrawal"("p_goal_id" "uuid", "p_expected_revision" bigint, "p_transaction" "jsonb", "p_tag_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS "public"."transaction"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_goal_name text;
  v_input public.transaction%ROWTYPE;
  v_row public.transaction%ROWTYPE;
BEGIN
  v_goal_name := public.lock_savings_goal_for_withdrawal(
    p_goal_id,
    p_expected_revision
  );

  SELECT populated.*
  INTO v_input
  FROM jsonb_populate_record(NULL::public.transaction, p_transaction) AS populated;

  IF v_input.kind IS DISTINCT FROM 'income'::public.transaction_kind THEN
    RAISE EXCEPTION 'Savings goal withdrawal must be an income'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM 1
  FROM public.monthly_budget mb
  WHERE mb.id = v_input.budget_id AND mb.user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Budget access denied' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.assert_savings_goal_withdrawal_tags(p_tag_ids);

  INSERT INTO public.transaction (
    id,
    budget_id,
    budget_line_id,
    account_id,
    name,
    amount,
    original_amount,
    original_currency,
    target_currency,
    exchange_rate,
    kind,
    transaction_date,
    checked_at,
    source_savings_goal_id,
    source_savings_goal_name
  ) VALUES (
    COALESCE(v_input.id, gen_random_uuid()),
    v_input.budget_id,
    v_input.budget_line_id,
    v_input.account_id,
    v_input.name,
    v_input.amount,
    v_input.original_amount,
    v_input.original_currency,
    v_input.target_currency,
    v_input.exchange_rate,
    v_input.kind,
    COALESCE(v_input.transaction_date, now()),
    v_input.checked_at,
    p_goal_id,
    v_goal_name
  )
  RETURNING * INTO v_row;

  INSERT INTO public.transaction_tag (transaction_id, tag_id)
  SELECT v_row.id, tag_id
  FROM unnest(COALESCE(p_tag_ids, ARRAY[]::uuid[])) AS tag_id;

  RETURN v_row;
END;
$$;

ALTER FUNCTION "public"."create_savings_goal_withdrawal"("p_goal_id" "uuid", "p_expected_revision" bigint, "p_transaction" "jsonb", "p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."create_template_with_lines"("p_user_id" "uuid", "p_name" "text", "p_description" "text" DEFAULT NULL::"text", "p_is_default" boolean DEFAULT false, "p_lines" "jsonb" DEFAULT NULL::"jsonb") RETURNS json
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  new_template_id uuid;
  new_template_line_id uuid;
  line_record jsonb;
  result json;
BEGIN
  IF (SELECT auth.uid()) IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Template creation denied: access not allowed'
      USING ERRCODE = 'P0001';
  END IF;

  -- SECURITY DEFINER bypasses RLS. Reject every missing/foreign tag before the
  -- template insert so no cross-tenant junction can ever be attempted.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(p_lines, '[]'::jsonb))
      AS line_item(value)
    CROSS JOIN LATERAL jsonb_array_elements_text(
      COALESCE(line_item.value->'tag_ids', '[]'::jsonb)
    ) AS requested_tag(value)
    LEFT JOIN public.tag owned_tag
      ON owned_tag.id = requested_tag.value::uuid
      AND owned_tag.user_id = p_user_id
    WHERE owned_tag.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Tag access denied'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.template (user_id, name, description, is_default)
  VALUES (p_user_id, p_name, p_description, p_is_default)
  RETURNING id INTO new_template_id;

  IF p_lines IS NOT NULL THEN
    FOR line_record IN SELECT * FROM jsonb_array_elements(p_lines)
    LOOP
      INSERT INTO public.template_line (
        template_id,
        name,
        amount,
        kind,
        recurrence,
        savings_goal_id,
        asset_id,
        account_id,
        description,
        original_amount,
        original_currency,
        target_currency,
        exchange_rate
      ) VALUES (
        new_template_id,
        line_record->>'name',
        line_record->>'amount',
        (line_record->>'kind')::public.transaction_kind,
        (line_record->>'recurrence')::public.transaction_recurrence,
        (line_record->>'savings_goal_id')::uuid,
        (line_record->>'asset_id')::uuid,
        (line_record->>'account_id')::uuid,
        line_record->>'description',
        line_record->>'original_amount',
        line_record->>'original_currency',
        line_record->>'target_currency',
        CASE
          WHEN (line_record->>'exchange_rate') IS NULL
            OR (line_record->>'exchange_rate') = ''
          THEN NULL
          ELSE (line_record->>'exchange_rate')::numeric
        END
      )
      RETURNING id INTO new_template_line_id;

      INSERT INTO public.template_line_tag (template_line_id, tag_id)
      SELECT new_template_line_id, requested_tag.value::uuid
      FROM jsonb_array_elements_text(
        COALESCE(line_record->'tag_ids', '[]'::jsonb)
      ) AS requested_tag(value)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  SELECT json_build_object(
    'id', t.id,
    'user_id', t.user_id,
    'name', t.name,
    'description', t.description,
    'is_default', t.is_default,
    'created_at', t.created_at,
    'updated_at', t.updated_at,
    'template_lines', COALESCE(
      (SELECT json_agg(json_build_object(
        'id', tl.id,
        'template_id', tl.template_id,
        'name', tl.name,
        'amount', tl.amount,
        'kind', tl.kind,
        'recurrence', tl.recurrence,
        'savings_goal_id', tl.savings_goal_id,
        'asset_id', tl.asset_id,
        'account_id', tl.account_id,
        'tag_ids', COALESCE(
          (SELECT json_agg(tlt.tag_id ORDER BY tlt.tag_id)
           FROM public.template_line_tag tlt
           WHERE tlt.template_line_id = tl.id),
          '[]'::json
        ),
        'description', tl.description,
        'original_amount', tl.original_amount,
        'original_currency', tl.original_currency,
        'target_currency', tl.target_currency,
        'exchange_rate', tl.exchange_rate,
        'created_at', tl.created_at,
        'updated_at', tl.updated_at
      ) ORDER BY tl.created_at)
      FROM public.template_line tl
      WHERE tl.template_id = new_template_id),
      '[]'::json
    )
  ) INTO result
  FROM public.template t
  WHERE t.id = new_template_id;

  RETURN result;
END;
$$;

ALTER FUNCTION "public"."create_template_with_lines"("p_user_id" "uuid", "p_name" "text", "p_description" "text", "p_is_default" boolean, "p_lines" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."delete_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_goal_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  SELECT tx.source_savings_goal_id
  INTO v_goal_id
  FROM public.transaction tx
  JOIN public.monthly_budget mb ON mb.id = tx.budget_id
  WHERE tx.id = p_transaction_id AND mb.user_id = v_uid;

  IF v_goal_id IS NULL THEN
    RAISE EXCEPTION 'Savings goal withdrawal not found' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.lock_savings_goal_for_withdrawal(
    v_goal_id,
    p_expected_revision
  );

  -- The DELETE takes the row lock itself, and transaction_tag cascades from it
  -- (transaction_tag_transaction_id_fkey ON DELETE CASCADE). Deleting the links
  -- first would also invert the lock order the update RPC uses.
  DELETE FROM public.transaction AS tx
  WHERE tx.id = p_transaction_id;
END;
$$;

ALTER FUNCTION "public"."delete_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enforce_account_link"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  IF NEW.account_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME IN ('budget_line', 'transaction') THEN
    SELECT mb.user_id
    INTO v_owner_id
    FROM public.monthly_budget mb
    WHERE mb.id = NEW.budget_id;
  ELSIF TG_TABLE_NAME = 'template_line' THEN
    SELECT t.user_id
    INTO v_owner_id
    FROM public.template t
    WHERE t.id = NEW.template_id;
  ELSE
    RAISE EXCEPTION 'Unsupported account link table: %', TG_TABLE_NAME
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.asset a
    WHERE a.id = NEW.account_id
      AND a.user_id = v_owner_id
  ) THEN
    RAISE EXCEPTION 'Account access denied'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_account_link"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enforce_asset_line_link"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_owner_id uuid;
  v_direction text;
BEGIN
  IF NEW.asset_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'budget_line' THEN
    SELECT mb.user_id
    INTO v_owner_id
    FROM public.monthly_budget mb
    WHERE mb.id = NEW.budget_id;
  ELSIF TG_TABLE_NAME = 'template_line' THEN
    SELECT t.user_id
    INTO v_owner_id
    FROM public.template t
    WHERE t.id = NEW.template_id;
  ELSE
    RAISE EXCEPTION 'Unsupported asset link table: %', TG_TABLE_NAME
      USING ERRCODE = 'P0001';
  END IF;

  SELECT a.direction
  INTO v_direction
  FROM public.asset a
  WHERE a.id = NEW.asset_id
    AND a.user_id = v_owner_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asset access denied'
      USING ERRCODE = 'P0001';
  END IF;

  -- Only an expense links to a debt.
  IF (v_direction = 'owe')
    IS DISTINCT FROM (NEW.kind = 'expense'::public.transaction_kind)
  THEN
    RAISE EXCEPTION 'Asset direction does not match the line kind'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_asset_line_link"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enforce_budget_line_savings_goal_source"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_owner_id uuid;
  v_goal_name text;
BEGIN
  -- Covers the ON DELETE SET NULL write too: unlinking is always free, and the
  -- name it leaves behind is exactly what keeps the provenance readable.
  IF NEW.source_savings_goal_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT mb.user_id
  INTO v_owner_id
  FROM public.monthly_budget mb
  WHERE mb.id = NEW.budget_id;

  SELECT sg.name
  INTO v_goal_name
  FROM public.savings_goal sg
  WHERE sg.id = NEW.source_savings_goal_id
    AND sg.user_id = v_owner_id;

  IF v_owner_id IS NULL OR v_goal_name IS NULL THEN
    RAISE EXCEPTION 'Savings goal access denied'
      USING ERRCODE = 'P0001';
  END IF;

  NEW.source_savings_goal_name := v_goal_name;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_budget_line_savings_goal_source"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enforce_savings_goal_line_link"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_owner_id uuid;
  v_budget_month int;
  v_budget_year int;
  v_target_date date;
  v_pay_day int;
  v_target_period_start date;
  v_target_period_index int;
  v_budget_period_index int;
  v_link_changed boolean := false;
BEGIN
  IF NEW.kind <> 'saving'::public.transaction_kind THEN
    NEW.savings_goal_id := NULL;
    RETURN NEW;
  END IF;

  IF NEW.savings_goal_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'budget_line' THEN
    SELECT mb.user_id, mb.month, mb.year
    INTO v_owner_id, v_budget_month, v_budget_year
    FROM public.monthly_budget mb
    WHERE mb.id = NEW.budget_id;

    IF TG_OP = 'INSERT' THEN
      v_link_changed := true;
    ELSE
      v_link_changed :=
        OLD.savings_goal_id IS DISTINCT FROM NEW.savings_goal_id
        OR OLD.kind IS DISTINCT FROM NEW.kind
        OR OLD.budget_id IS DISTINCT FROM NEW.budget_id;
    END IF;
  ELSIF TG_TABLE_NAME = 'template_line' THEN
    SELECT t.user_id
    INTO v_owner_id
    FROM public.template t
    WHERE t.id = NEW.template_id;
  ELSE
    RAISE EXCEPTION 'Unsupported savings goal link table: %', TG_TABLE_NAME
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_TABLE_NAME = 'budget_line' AND v_link_changed THEN
    SELECT sg.target_date
    INTO v_target_date
    FROM public.savings_goal sg
    WHERE sg.id = NEW.savings_goal_id
      AND sg.user_id = v_owner_id
    FOR SHARE;
  ELSE
    SELECT sg.target_date
    INTO v_target_date
    FROM public.savings_goal sg
    WHERE sg.id = NEW.savings_goal_id
      AND sg.user_id = v_owner_id
    FOR KEY SHARE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Savings goal access denied'
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_TABLE_NAME = 'budget_line'
    AND v_link_changed
    AND v_target_date IS NOT NULL
  THEN
    SELECT CASE
      WHEN raw_user_meta_data->>'payDayOfMonth' ~ '^[0-9]+$'
      THEN GREATEST(
        1,
        LEAST(31, (raw_user_meta_data->>'payDayOfMonth')::int)
      )
      ELSE NULL
    END
    INTO v_pay_day
    FROM auth.users
    WHERE id = v_owner_id;

    v_target_period_start := date_trunc('month', v_target_date)::date;
    IF v_pay_day IS NOT NULL AND v_pay_day <> 1 THEN
      IF EXTRACT(DAY FROM v_target_date) < v_pay_day THEN
        v_target_period_start :=
          (v_target_period_start - INTERVAL '1 month')::date;
      END IF;
      IF v_pay_day > 15 THEN
        v_target_period_start :=
          (v_target_period_start + INTERVAL '1 month')::date;
      END IF;
    END IF;

    v_target_period_index :=
      EXTRACT(YEAR FROM v_target_period_start)::int * 12
      + EXTRACT(MONTH FROM v_target_period_start)::int;
    v_budget_period_index := v_budget_year * 12 + v_budget_month;

    IF v_budget_period_index > v_target_period_index THEN
      RAISE EXCEPTION 'Savings goal line outside target horizon'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$_$;

ALTER FUNCTION "public"."enforce_savings_goal_line_link"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enforce_savings_goal_plan_withdrawal_owner"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  SELECT sg.user_id INTO v_owner_id
  FROM public.savings_goal sg
  WHERE sg.id = NEW.savings_goal_id;

  IF v_owner_id IS NULL OR NEW.user_id IS DISTINCT FROM v_owner_id THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_savings_goal_plan_withdrawal_owner"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enforce_template_limit_per_user"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_count integer;
  v_limit constant integer := 5;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtext('template_limit'),
    hashtext(NEW.user_id::text)
  );

  -- Schema enforces template.user_id NOT NULL, so NEW.user_id is always set.
  SELECT count(*) INTO v_count
  FROM public.template
  WHERE user_id = NEW.user_id;

  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'TEMPLATE_LIMIT_EXCEEDED: user % already owns % templates (limit %)',
      NEW.user_id, v_count, v_limit
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_template_limit_per_user"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enforce_transaction_budget_line_link"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_line_budget_id uuid;
BEGIN
  IF NEW.budget_line_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT bl.budget_id
  INTO v_line_budget_id
  FROM public.budget_line bl
  WHERE bl.id = NEW.budget_line_id;

  IF v_line_budget_id IS NULL OR v_line_budget_id <> NEW.budget_id THEN
    RAISE EXCEPTION 'Budget line access denied'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_transaction_budget_line_link"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."enforce_transaction_savings_goal_source"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_owner_id uuid;
  v_line_source_goal_id uuid;
  v_line_kind public.transaction_kind;
  v_line_found boolean;
BEGIN
  -- Covers the ON DELETE SET NULL write too: unlinking is always free.
  IF NEW.source_savings_goal_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT mb.user_id
  INTO v_owner_id
  FROM public.monthly_budget mb
  WHERE mb.id = NEW.budget_id;

  IF v_owner_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.savings_goal sg
    WHERE sg.id = NEW.source_savings_goal_id
      AND sg.user_id = v_owner_id
  ) THEN
    RAISE EXCEPTION 'Savings goal access denied'
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.budget_line_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Allocated: the line must be the plan for THIS withdrawal. Anything else —
  -- an expense envelope, a contribution forecast, a plan on another goal —
  -- would attribute the movement to a forecast that never announced it.
  -- Same-budget coherence is already carried by enforce_transaction_budget_line_link.
  SELECT true, bl.source_savings_goal_id, bl.kind
  INTO v_line_found, v_line_source_goal_id, v_line_kind
  FROM public.budget_line bl
  WHERE bl.id = NEW.budget_line_id;

  IF NOT COALESCE(v_line_found, false)
    OR v_line_kind IS DISTINCT FROM 'income'::public.transaction_kind
    OR v_line_source_goal_id IS DISTINCT FROM NEW.source_savings_goal_id
  THEN
    RAISE EXCEPTION 'Savings goal withdrawal must realize its own forecast'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_transaction_savings_goal_source"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."generate_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_start_month" integer, "p_start_year" integer, "p_count" integer DEFAULT 12, "p_excluded_savings_goal_ids_by_period" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_offset integer;
  v_period_index integer;
  v_month integer;
  v_year integer;
  v_leaf_result jsonb;
  v_created_budget_ids uuid[] := '{}'::uuid[];
  v_skipped_months jsonb := '[]'::jsonb;
  v_excluded_goal_ids uuid[];
  v_constraint_name text;
BEGIN
  IF p_user_id IS NULL
    OR (
      auth.uid() IS DISTINCT FROM p_user_id
      AND current_user <> 'service_role'
    )
  THEN
    RAISE EXCEPTION 'User access denied';
  END IF;

  IF p_start_month NOT BETWEEN 1 AND 12
    OR p_start_year NOT BETWEEN 2020 AND EXTRACT(YEAR FROM CURRENT_DATE)::integer + 10
    OR p_count NOT BETWEEN 1 AND 36
    OR p_start_year + ((p_start_month - 1 + p_count - 1) / 12)
      > EXTRACT(YEAR FROM CURRENT_DATE)::integer + 10
  THEN
    RAISE EXCEPTION 'Invalid budget generation period';
  END IF;

  IF jsonb_typeof(COALESCE(p_excluded_savings_goal_ids_by_period, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'Invalid savings goal exclusions';
  END IF;

  PERFORM 1
  FROM public.template
  WHERE id = p_template_id
    AND user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template not found or access denied';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended('generate_budgets:' || p_user_id::text, 0)
  );

  FOR v_offset IN 0..p_count - 1
  LOOP
    v_period_index := p_start_year * 12 + p_start_month - 1 + v_offset;
    v_year := v_period_index / 12;
    v_month := v_period_index % 12 + 1;

    IF EXISTS (
      SELECT 1
      FROM public.monthly_budget
      WHERE user_id = p_user_id
        AND month = v_month
        AND year = v_year
    ) THEN
      v_skipped_months := v_skipped_months || jsonb_build_array(
        jsonb_build_object('month', v_month, 'year', v_year)
      );
      CONTINUE;
    END IF;

    SELECT COALESCE(array_agg(value::uuid), '{}'::uuid[])
    INTO v_excluded_goal_ids
    FROM jsonb_array_elements_text(
      COALESCE(
        p_excluded_savings_goal_ids_by_period -> (v_month || '/' || v_year),
        '[]'::jsonb
      )
    ) AS value;

    BEGIN
      v_leaf_result := public.create_budget_from_template(
        p_user_id := p_user_id,
        p_template_id := p_template_id,
        p_month := v_month,
        p_year := v_year,
        p_description := 'Budget ' || v_month || '/' || v_year,
        p_excluded_savings_goal_ids := v_excluded_goal_ids
      );
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint_name = CONSTRAINT_NAME;
      IF v_constraint_name IS DISTINCT FROM 'unique_month_year_per_user' THEN
        RAISE;
      END IF;
      v_skipped_months := v_skipped_months || jsonb_build_array(
        jsonb_build_object('month', v_month, 'year', v_year)
      );
      CONTINUE;
    END;
    v_created_budget_ids := array_append(
      v_created_budget_ids,
      (v_leaf_result -> 'budget' ->> 'id')::uuid
    );
  END LOOP;

  RETURN jsonb_build_object(
    'created_budget_ids', to_jsonb(v_created_budget_ids),
    'skipped_months', v_skipped_months
  );
END;
$$;

ALTER FUNCTION "public"."generate_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_start_month" integer, "p_start_year" integer, "p_count" integer, "p_excluded_savings_goal_ids_by_period" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_savings_goal_deletion_impact"("p_goal_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.savings_goal
    WHERE id = p_goal_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'goalId', p_goal_id,
    'templateLines', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'lineId', tl.id,
          'templateId', t.id,
          'templateName', t.name,
          'name', tl.name,
          'amount', tl.amount,
          'recurrence', tl.recurrence,
          'updatedAt', tl.updated_at
        )
        ORDER BY t.name, tl.name, tl.id
      )
      FROM public.template_line tl
      JOIN public.template t ON t.id = tl.template_id
      WHERE tl.savings_goal_id = p_goal_id
        AND t.user_id = v_uid
    ), '[]'::jsonb),
    'budgets', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'budgetId', grouped_budget.budget_id,
          'month', grouped_budget.month,
          'year', grouped_budget.year,
          'lines', grouped_budget.lines
        )
        ORDER BY grouped_budget.year, grouped_budget.month, grouped_budget.budget_id
      )
      FROM (
        SELECT
          mb.id AS budget_id,
          mb.month,
          mb.year,
          jsonb_agg(
            jsonb_build_object(
              'lineId', bl.id,
              'name', bl.name,
              'amount', bl.amount,
              'recurrence', bl.recurrence,
              'checkedAt', bl.checked_at,
              'updatedAt', bl.updated_at,
              'transactions', COALESCE((
                SELECT jsonb_agg(
                  jsonb_build_object(
                    'id', tx.id,
                    'budgetId', tx.budget_id,
                    'budgetLineId', tx.budget_line_id,
                    'name', tx.name,
                    'amount', tx.amount,
                    'kind', tx.kind,
                    'transactionDate', tx.transaction_date,
                    'checkedAt', tx.checked_at,
                    'createdAt', tx.created_at,
                    'updatedAt', tx.updated_at,
                    'originalAmount', tx.original_amount,
                    'originalCurrency', tx.original_currency,
                    'targetCurrency', tx.target_currency,
                    'exchangeRate', tx.exchange_rate
                  )
                  ORDER BY tx.transaction_date DESC, tx.id
                )
                FROM public.transaction tx
                WHERE tx.budget_line_id = bl.id
              ), '[]'::jsonb)
            )
            ORDER BY bl.name, bl.id
          ) AS lines
        FROM public.budget_line bl
        JOIN public.monthly_budget mb ON mb.id = bl.budget_id
        WHERE bl.savings_goal_id = p_goal_id
          AND mb.user_id = v_uid
        GROUP BY mb.id, mb.month, mb.year
      ) grouped_budget
    ), '[]'::jsonb),
    -- Incomes sourced from the goal. Preserved by every deletion mode, so they
    -- are reported apart from the deletable sets and stay out of the revision.
    'withdrawals', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'transactionId', tx.id,
          'budgetId', tx.budget_id,
          'name', tx.name,
          'transactionDate', tx.transaction_date,
          'amount', tx.amount
        )
        ORDER BY tx.transaction_date DESC, tx.id
      )
      FROM public.transaction tx
      JOIN public.monthly_budget mb ON mb.id = tx.budget_id
      WHERE tx.source_savings_goal_id = p_goal_id
        AND mb.user_id = v_uid
    ), '[]'::jsonb),
    'revision', jsonb_build_object(
      'templateLines', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('id', tl.id, 'updatedAt', tl.updated_at)
          ORDER BY tl.id
        )
        FROM public.template_line tl
        JOIN public.template t ON t.id = tl.template_id
        WHERE tl.savings_goal_id = p_goal_id
          AND t.user_id = v_uid
      ), '[]'::jsonb),
      'budgetLines', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('id', bl.id, 'updatedAt', bl.updated_at)
          ORDER BY bl.id
        )
        FROM public.budget_line bl
        JOIN public.monthly_budget mb ON mb.id = bl.budget_id
        WHERE bl.savings_goal_id = p_goal_id
          AND mb.user_id = v_uid
      ), '[]'::jsonb),
      'transactions', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('id', tx.id, 'updatedAt', tx.updated_at)
          ORDER BY tx.id
        )
        FROM public.transaction tx
        JOIN public.budget_line bl ON bl.id = tx.budget_line_id
        JOIN public.monthly_budget mb ON mb.id = bl.budget_id
        WHERE bl.savings_goal_id = p_goal_id
          AND mb.user_id = v_uid
      ), '[]'::jsonb)
    )
  );
END;
$$;

ALTER FUNCTION "public"."get_savings_goal_deletion_impact"("p_goal_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."list_asset_movements"("p_since" timestamp with time zone) RETURNS TABLE("movement" "text", "id" "uuid", "budget_line_id" "uuid", "kind" "public"."transaction_kind", "amount" "text", "checked_at" timestamp with time zone, "account_id" "uuid", "asset_id" "uuid")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  WITH own_budget AS (
    SELECT mb.id
    FROM public.monthly_budget mb
    WHERE mb.user_id = (SELECT auth.uid())
  ),
  linked_line AS (
    SELECT bl.id, bl.kind, bl.amount, bl.checked_at, bl.account_id, bl.asset_id
    FROM public.budget_line bl
    JOIN own_budget ob ON ob.id = bl.budget_id
    WHERE (bl.account_id IS NOT NULL OR bl.asset_id IS NOT NULL)
      AND (
        bl.checked_at > p_since
        OR EXISTS (
          SELECT 1
          FROM public.transaction t
          WHERE t.budget_line_id = bl.id
            AND t.checked_at > p_since
        )
      )
  )
  SELECT 'line', l.id, NULL::uuid, l.kind, l.amount, l.checked_at,
         l.account_id, l.asset_id
  FROM linked_line l
  UNION ALL
  SELECT 'real', t.id, t.budget_line_id, t.kind, t.amount, t.checked_at,
         NULL::uuid, NULL::uuid
  FROM public.transaction t
  JOIN linked_line l ON l.id = t.budget_line_id
  WHERE t.checked_at IS NOT NULL
  UNION ALL
  SELECT 'free', t.id, NULL::uuid, t.kind, t.amount, t.checked_at,
         t.account_id, NULL::uuid
  FROM public.transaction t
  JOIN own_budget ob ON ob.id = t.budget_id
  WHERE t.budget_line_id IS NULL
    AND t.account_id IS NOT NULL
    AND t.checked_at > p_since
$$;

ALTER FUNCTION "public"."list_asset_movements"("p_since" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."list_asset_movements_for"("p_since" timestamp with time zone, "p_asset_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("movement" "text", "id" "uuid", "budget_line_id" "uuid", "kind" "public"."transaction_kind", "amount" "text", "checked_at" timestamp with time zone, "account_id" "uuid", "asset_id" "uuid", "name" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  WITH own_budget AS (
    SELECT mb.id
    FROM public.monthly_budget mb
    WHERE mb.user_id = (SELECT auth.uid())
  ),
  linked_line AS (
    SELECT bl.id, bl.kind, bl.amount, bl.checked_at, bl.account_id,
           bl.asset_id, bl.name
    FROM public.budget_line bl
    JOIN own_budget ob ON ob.id = bl.budget_id
    WHERE (bl.account_id IS NOT NULL OR bl.asset_id IS NOT NULL)
      AND (
        p_asset_id IS NULL
        OR bl.account_id = p_asset_id
        OR bl.asset_id = p_asset_id
      )
      AND (
        bl.checked_at > p_since
        OR EXISTS (
          SELECT 1
          FROM public.transaction t
          WHERE t.budget_line_id = bl.id
            AND t.checked_at > p_since
        )
      )
  )
  SELECT 'line', l.id, NULL::uuid, l.kind, l.amount, l.checked_at,
         l.account_id, l.asset_id, l.name
  FROM linked_line l
  UNION ALL
  SELECT 'real', t.id, t.budget_line_id, t.kind, t.amount, t.checked_at,
         NULL::uuid, NULL::uuid, t.name
  FROM public.transaction t
  JOIN linked_line l ON l.id = t.budget_line_id
  WHERE t.checked_at IS NOT NULL
  UNION ALL
  SELECT 'free', t.id, NULL::uuid, t.kind, t.amount, t.checked_at,
         t.account_id, NULL::uuid, t.name
  FROM public.transaction t
  JOIN own_budget ob ON ob.id = t.budget_id
  WHERE t.budget_line_id IS NULL
    AND t.account_id IS NOT NULL
    AND (p_asset_id IS NULL OR t.account_id = p_asset_id)
    AND t.checked_at > p_since
$$;

ALTER FUNCTION "public"."list_asset_movements_for"("p_since" timestamp with time zone, "p_asset_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."lock_savings_goal_for_withdrawal"("p_goal_id" "uuid", "p_expected_revision" bigint) RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_name text;
  v_revision bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('savings_goal_withdrawal'),
    hashtext(p_goal_id::text)
  );

  SELECT sg.name, sg.balance_revision
  INTO v_name, v_revision
  FROM public.savings_goal sg
  WHERE sg.id = p_goal_id AND sg.user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  IF v_revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Savings goal balance changed' USING ERRCODE = 'P0001';
  END IF;

  RETURN v_name;
END;
$$;

ALTER FUNCTION "public"."lock_savings_goal_for_withdrawal"("p_goal_id" "uuid", "p_expected_revision" bigint) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."mcp_oauth_claim_refresh"("p_hash" "text", "p_client_id" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  t public.mcp_oauth_token;
  c public.mcp_connection;
BEGIN
  SELECT * INTO t FROM public.mcp_oauth_token WHERE refresh_hash = p_hash;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.mcp_connection WHERE id = t.connection_id FOR UPDATE;
  IF NOT FOUND OR c.client_id <> p_client_id OR c.generation <> t.generation
    OR c.revoked_at IS NOT NULL OR c.encrypted_upstream IS NULL OR c.wrapped_client_key IS NULL
    OR c.grant_expires_at IS NULL OR c.grant_expires_at <= now()
  THEN RETURN NULL; END IF;
  SELECT * INTO t FROM public.mcp_oauth_token WHERE id = t.id FOR UPDATE;
  IF NOT FOUND OR t.refresh_expires_at <= now() THEN RETURN NULL; END IF;
  IF t.consumed_at IS NOT NULL THEN
    UPDATE public.mcp_connection SET revoked_at = now(), wrapped_client_key = NULL,
      encrypted_upstream = NULL WHERE id = c.id;
    RETURN NULL;
  END IF;
  UPDATE public.mcp_oauth_token SET consumed_at = now() WHERE id = t.id;
  RETURN jsonb_build_object('connection', to_jsonb(c), 'token_id', t.id);
END;
$$;

ALTER FUNCTION "public"."mcp_oauth_claim_refresh"("p_hash" "text", "p_client_id" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."mcp_oauth_complete_authorization"("p_id" "uuid", "p_user_id" "uuid", "p_client_name" "text", "p_mode" "text", "p_wrapped_key" "text", "p_upstream" "text", "p_code_hash" "text", "p_generation" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  a public.mcp_oauth_authorization;
  connection uuid;
BEGIN
  SELECT * INTO a FROM public.mcp_oauth_authorization WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR a.status <> 'approving' OR a.expires_at <= now() THEN RETURN NULL; END IF;
  INSERT INTO public.mcp_connection
    (user_id, client_id, client_name, mode, wrapped_client_key, encrypted_upstream,
     generation, grant_expires_at, authorized_at, revoked_at)
  VALUES (p_user_id, a.client_id, p_client_name, p_mode, p_wrapped_key, p_upstream,
          p_generation, now() + interval '30 days', now(), NULL)
  ON CONFLICT (user_id, client_id) DO UPDATE SET
    client_name = EXCLUDED.client_name, mode = EXCLUDED.mode,
    wrapped_client_key = EXCLUDED.wrapped_client_key, encrypted_upstream = EXCLUDED.encrypted_upstream,
    generation = EXCLUDED.generation, grant_expires_at = EXCLUDED.grant_expires_at,
    authorized_at = EXCLUDED.authorized_at, revoked_at = NULL
  RETURNING id INTO connection;
  UPDATE public.mcp_oauth_authorization SET status = 'authorized', connection_id = connection,
    generation = p_generation, code_hash = p_code_hash, expires_at = now() + interval '1 minute'
  WHERE id = a.id;
  RETURN connection;
END;
$$;

ALTER FUNCTION "public"."mcp_oauth_complete_authorization"("p_id" "uuid", "p_user_id" "uuid", "p_client_name" "text", "p_mode" "text", "p_wrapped_key" "text", "p_upstream" "text", "p_code_hash" "text", "p_generation" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."mcp_oauth_exchange_code"("p_code_hash" "text", "p_client_id" "text", "p_redirect_uri" "text", "p_resource" "text", "p_access_hash" "text", "p_refresh_hash" "text", "p_access_expires_at" timestamp with time zone) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  a public.mcp_oauth_authorization;
  c public.mcp_connection;
BEGIN
  SELECT * INTO a FROM public.mcp_oauth_authorization
    WHERE code_hash = p_code_hash AND client_id = p_client_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO c FROM public.mcp_connection WHERE id = a.connection_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO a FROM public.mcp_oauth_authorization WHERE id = a.id FOR UPDATE;
  IF NOT FOUND OR a.status <> 'authorized' OR a.expires_at <= now()
    OR (p_redirect_uri IS NOT NULL AND a.redirect_uri <> p_redirect_uri) OR a.resource <> p_resource
    OR c.client_id <> p_client_id OR c.generation <> a.generation OR c.revoked_at IS NOT NULL
    OR c.wrapped_client_key IS NULL OR c.encrypted_upstream IS NULL
    OR c.grant_expires_at IS NULL OR c.grant_expires_at <= now()
    OR p_access_expires_at <= now() OR p_access_expires_at > c.grant_expires_at
  THEN RETURN false; END IF;
  INSERT INTO public.mcp_oauth_token
    (connection_id, generation, access_hash, refresh_hash, access_expires_at, refresh_expires_at)
  VALUES (c.id, c.generation, p_access_hash, p_refresh_hash, p_access_expires_at, c.grant_expires_at);
  UPDATE public.mcp_oauth_authorization SET status = 'consumed' WHERE id = a.id;
  RETURN true;
END;
$$;

ALTER FUNCTION "public"."mcp_oauth_exchange_code"("p_code_hash" "text", "p_client_id" "text", "p_redirect_uri" "text", "p_resource" "text", "p_access_hash" "text", "p_refresh_hash" "text", "p_access_expires_at" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."mcp_oauth_finish_refresh"("p_token_id" "uuid", "p_upstream" "text", "p_access_hash" "text", "p_refresh_hash" "text", "p_access_expires_at" timestamp with time zone) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  t public.mcp_oauth_token;
  c public.mcp_connection;
BEGIN
  SELECT * INTO t FROM public.mcp_oauth_token WHERE id = p_token_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO c FROM public.mcp_connection WHERE id = t.connection_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO t FROM public.mcp_oauth_token WHERE id = t.id FOR UPDATE;
  IF NOT FOUND OR c.generation <> t.generation OR c.revoked_at IS NOT NULL
    OR c.wrapped_client_key IS NULL OR c.encrypted_upstream IS NULL
    OR c.grant_expires_at IS NULL OR c.grant_expires_at <= now()
    OR t.consumed_at IS NULL OR t.replaced_at IS NOT NULL OR t.refresh_expires_at <= now()
    OR p_access_expires_at <= now() OR p_access_expires_at > c.grant_expires_at
  THEN RETURN false; END IF;
  INSERT INTO public.mcp_oauth_token
    (connection_id, generation, access_hash, refresh_hash, access_expires_at, refresh_expires_at)
  VALUES (c.id, c.generation, p_access_hash, p_refresh_hash, p_access_expires_at, t.refresh_expires_at);
  UPDATE public.mcp_connection SET encrypted_upstream = p_upstream WHERE id = c.id;
  UPDATE public.mcp_oauth_token SET replaced_at = now() WHERE id = t.id;
  RETURN true;
END;
$$;

ALTER FUNCTION "public"."mcp_oauth_finish_refresh"("p_token_id" "uuid", "p_upstream" "text", "p_access_hash" "text", "p_refresh_hash" "text", "p_access_expires_at" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."mcp_oauth_purge_orphan_clients"() RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  candidate text;
BEGIN
  FOR candidate IN
    SELECT c.id FROM public.mcp_oauth_client c
    WHERE c.created_at < now() - interval '30 days'
      AND NOT EXISTS (SELECT 1 FROM public.mcp_oauth_authorization a WHERE a.client_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM public.mcp_connection g WHERE g.client_id = c.id)
    FOR UPDATE OF c SKIP LOCKED
  LOOP
    -- A separate statement rechecks a fresh snapshot after locking the client.
    -- The FK's key-share lock prevents a concurrent authorization being cascaded away.
    DELETE FROM public.mcp_oauth_client c WHERE c.id = candidate
      AND NOT EXISTS (SELECT 1 FROM public.mcp_oauth_authorization a WHERE a.client_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM public.mcp_connection g WHERE g.client_id = c.id);
  END LOOP;
END;
$$;

ALTER FUNCTION "public"."mcp_oauth_purge_orphan_clients"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."reconcile_savings_goal_target_date"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_expected_target_date" "date", "p_patch" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_goal public.savings_goal%ROWTYPE;
  v_candidate record;
  v_candidate_ids uuid[];
  v_confirmed_ids uuid[];
  v_affected_line_ids uuid[];
  v_touched_budget_ids uuid[];
  v_pay_day int;
  v_new_start_date date;
  v_new_target_date date;
  v_current_period_start date;
  v_previous_target_period_start date;
  v_new_target_period_start date;
  v_current_period_index int;
  v_previous_target_period_index int;
  v_new_target_period_index int;
  v_goal_json jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  IF p_mode NOT IN ('freeze', 'remove') THEN
    RAISE EXCEPTION 'Savings goal reconciliation mode invalid'
      USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_typeof(p_patch) <> 'object'
    OR NOT (p_patch ? 'target_date')
    OR p_patch->'target_date' = 'null'::jsonb
  THEN
    RAISE EXCEPTION 'Savings goal reconciliation patch invalid'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(p_patch) AS patch_key
    WHERE patch_key NOT IN (
      'name',
      'start_date',
      'target_amount',
      'target_date',
      'status',
      'original_target_amount',
      'original_currency',
      'target_currency',
      'exchange_rate',
      'initial_amount'
    )
  ) THEN
    RAISE EXCEPTION 'Savings goal reconciliation patch invalid'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('apply_savings_goal_plan'),
    hashtext(p_goal_id::text)
  );

  SELECT *
  INTO v_goal
  FROM public.savings_goal
  WHERE id = p_goal_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Savings goal access denied' USING ERRCODE = 'P0001';
  END IF;

  IF v_goal.target_date IS NULL
    OR v_goal.target_date IS DISTINCT FROM p_expected_target_date
  THEN
    RAISE EXCEPTION 'Savings goal reconciliation conflict'
      USING ERRCODE = 'P0001';
  END IF;

  v_new_target_date := (p_patch->>'target_date')::date;
  v_new_start_date := CASE
    WHEN p_patch ? 'start_date' THEN (p_patch->>'start_date')::date
    ELSE v_goal.start_date
  END;
  IF v_new_start_date IS NOT NULL
    AND v_new_start_date > v_new_target_date
  THEN
    RAISE EXCEPTION 'Savings goal reconciliation patch invalid'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT CASE
    WHEN raw_user_meta_data->>'payDayOfMonth' ~ '^[0-9]+$'
    THEN GREATEST(
      1,
      LEAST(31, (raw_user_meta_data->>'payDayOfMonth')::int)
    )
    ELSE NULL
  END
  INTO v_pay_day
  FROM auth.users
  WHERE id = v_uid;

  v_current_period_start := date_trunc('month', CURRENT_DATE)::date;
  v_previous_target_period_start :=
    date_trunc('month', v_goal.target_date)::date;
  v_new_target_period_start := date_trunc('month', v_new_target_date)::date;

  IF v_pay_day IS NOT NULL AND v_pay_day <> 1 THEN
    IF EXTRACT(DAY FROM CURRENT_DATE) < v_pay_day THEN
      v_current_period_start :=
        (v_current_period_start - INTERVAL '1 month')::date;
    END IF;
    IF EXTRACT(DAY FROM v_goal.target_date) < v_pay_day THEN
      v_previous_target_period_start :=
        (v_previous_target_period_start - INTERVAL '1 month')::date;
    END IF;
    IF EXTRACT(DAY FROM v_new_target_date) < v_pay_day THEN
      v_new_target_period_start :=
        (v_new_target_period_start - INTERVAL '1 month')::date;
    END IF;
    IF v_pay_day > 15 THEN
      v_current_period_start :=
        (v_current_period_start + INTERVAL '1 month')::date;
      v_previous_target_period_start :=
        (v_previous_target_period_start + INTERVAL '1 month')::date;
      v_new_target_period_start :=
        (v_new_target_period_start + INTERVAL '1 month')::date;
    END IF;
  END IF;

  v_current_period_index :=
    EXTRACT(YEAR FROM v_current_period_start)::int * 12
    + EXTRACT(MONTH FROM v_current_period_start)::int;
  v_previous_target_period_index :=
    EXTRACT(YEAR FROM v_previous_target_period_start)::int * 12
    + EXTRACT(MONTH FROM v_previous_target_period_start)::int;
  v_new_target_period_index :=
    EXTRACT(YEAR FROM v_new_target_period_start)::int * 12
    + EXTRACT(MONTH FROM v_new_target_period_start)::int;

  IF v_new_target_period_index >= v_previous_target_period_index THEN
    RAISE EXCEPTION 'Savings goal reconciliation conflict'
      USING ERRCODE = 'P0001';
  END IF;

  CREATE TEMP TABLE reconciliation_candidates (
    line_id uuid PRIMARY KEY,
    budget_id uuid NOT NULL
  ) ON COMMIT DROP;

  -- Lock the exact candidate rows while taking the authoritative snapshot.
  FOR v_candidate IN
    SELECT bl.id AS line_id, bl.budget_id
    FROM public.budget_line bl
    JOIN public.monthly_budget mb ON mb.id = bl.budget_id
    WHERE mb.user_id = v_uid
      AND bl.savings_goal_id = p_goal_id
      AND bl.kind = 'saving'::public.transaction_kind
      AND bl.checked_at IS NULL
      AND bl.is_manually_adjusted = false
      AND (mb.year * 12 + mb.month) >= v_current_period_index
      AND (mb.year * 12 + mb.month) > v_new_target_period_index
    FOR UPDATE OF bl
  LOOP
    INSERT INTO reconciliation_candidates (line_id, budget_id)
    VALUES (v_candidate.line_id, v_candidate.budget_id);
  END LOOP;

  SELECT COALESCE(array_agg(line_id ORDER BY line_id), ARRAY[]::uuid[])
  INTO v_candidate_ids
  FROM reconciliation_candidates;

  SELECT COALESCE(array_agg(id ORDER BY id), ARRAY[]::uuid[])
  INTO v_confirmed_ids
  FROM (
    SELECT DISTINCT requested.id
    FROM unnest(COALESCE(p_budget_line_ids, ARRAY[]::uuid[])) AS requested(id)
  ) confirmed;

  IF COALESCE(array_length(p_budget_line_ids, 1), 0)
      <> COALESCE(array_length(v_confirmed_ids, 1), 0)
    OR v_candidate_ids <> v_confirmed_ids
  THEN
    RAISE EXCEPTION 'Savings goal reconciliation conflict'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_mode = 'freeze' THEN
    UPDATE public.budget_line bl
    SET savings_goal_id = NULL,
        is_manually_adjusted = true,
        updated_at = NOW()
    FROM reconciliation_candidates candidate
    WHERE bl.id = candidate.line_id;
  ELSE
    DELETE FROM public.budget_line bl
    USING reconciliation_candidates candidate
    WHERE bl.id = candidate.line_id;
  END IF;

  UPDATE public.savings_goal sg
  SET
    name = CASE
      WHEN p_patch ? 'name' THEN p_patch->>'name'
      ELSE sg.name
    END,
    start_date = CASE
      WHEN p_patch ? 'start_date' THEN (p_patch->>'start_date')::date
      ELSE sg.start_date
    END,
    target_amount = CASE
      WHEN p_patch ? 'target_amount' THEN p_patch->>'target_amount'
      ELSE sg.target_amount
    END,
    target_date = v_new_target_date,
    status = CASE
      WHEN p_patch ? 'status'
      THEN (p_patch->>'status')::public.savings_goal_status
      ELSE sg.status
    END,
    original_target_amount = CASE
      WHEN p_patch ? 'original_target_amount'
      THEN p_patch->>'original_target_amount'
      ELSE sg.original_target_amount
    END,
    original_currency = CASE
      WHEN p_patch ? 'original_currency' THEN p_patch->>'original_currency'
      ELSE sg.original_currency
    END,
    target_currency = CASE
      WHEN p_patch ? 'target_currency' THEN p_patch->>'target_currency'
      ELSE sg.target_currency
    END,
    exchange_rate = CASE
      WHEN p_patch ? 'exchange_rate'
      THEN (p_patch->>'exchange_rate')::numeric
      ELSE sg.exchange_rate
    END,
    initial_amount = CASE
      WHEN p_patch ? 'initial_amount' THEN p_patch->>'initial_amount'
      ELSE sg.initial_amount
    END,
    updated_at = NOW()
  WHERE sg.id = p_goal_id
    AND sg.user_id = v_uid
  RETURNING to_jsonb(sg) INTO v_goal_json;

  SELECT
    COALESCE(
      array_agg(line_id ORDER BY line_id),
      ARRAY[]::uuid[]
    ),
    COALESCE(
      array_agg(DISTINCT budget_id ORDER BY budget_id),
      ARRAY[]::uuid[]
    )
  INTO v_affected_line_ids, v_touched_budget_ids
  FROM reconciliation_candidates;

  RETURN jsonb_build_object(
    'goal', v_goal_json,
    'affected_line_ids', v_affected_line_ids,
    'touched_budget_ids', v_touched_budget_ids
  );
END;
$_$;

ALTER FUNCTION "public"."reconcile_savings_goal_target_date"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_expected_target_date" "date", "p_patch" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."record_transaction_import_fingerprint"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.transaction_import_fingerprint (fingerprint, budget_id)
    VALUES (NEW.import_fingerprint, NEW.budget_id);
  ELSE
    UPDATE public.transaction_import_fingerprint
    SET budget_id = NEW.budget_id
    WHERE fingerprint = NEW.import_fingerprint
      AND budget_id = OLD.budget_id;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."record_transaction_import_fingerprint"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."rekey_user_encrypted_data"("p_user_id" "uuid", "p_budget_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_transactions" "jsonb" DEFAULT '[]'::"jsonb", "p_template_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_savings_goals" "jsonb" DEFAULT '[]'::"jsonb", "p_monthly_budgets" "jsonb" DEFAULT '[]'::"jsonb", "p_key_check" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  LOCK TABLE public.savings_goal_plan_withdrawal
    IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.asset_snapshot IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.user_reconciliation IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (
    SELECT 1
    FROM public.user_reconciliation r
    WHERE r.user_id = p_user_id AND r.starting_amount IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'rekey: starting amount requires v4'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.asset_snapshot s
    WHERE s.user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'rekey: asset snapshot requires v3'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.savings_goal_plan_withdrawal w
    WHERE w.user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'rekey: plan withdrawal requires v2'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.rekey_user_encrypted_data_with_starting_amount(
    p_user_id,
    NULL,
    '[]'::jsonb,
    '[]'::jsonb,
    p_budget_lines,
    p_transactions,
    p_template_lines,
    p_savings_goals,
    p_monthly_budgets,
    p_key_check
  );
END;
$$;

ALTER FUNCTION "public"."rekey_user_encrypted_data"("p_user_id" "uuid", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."rekey_user_encrypted_data_core"("p_user_id" "uuid", "p_budget_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_transactions" "jsonb" DEFAULT '[]'::"jsonb", "p_template_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_savings_goals" "jsonb" DEFAULT '[]'::"jsonb", "p_monthly_budgets" "jsonb" DEFAULT '[]'::"jsonb", "p_key_check" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_rows integer;
  v_expected integer;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'rekey: p_user_id is required'
      USING ERRCODE = 'P0001';
  END IF;

  -- Verrou exclusif sur la ligne de clé : sérialise les rekeys concurrents
  PERFORM 1 FROM public.user_encryption_key
  WHERE user_id = p_user_id
  FOR UPDATE;

  -- budget_line.amount + original_amount (propriété via monthly_budget)
  v_expected := jsonb_array_length(p_budget_lines);
  IF v_expected > 0 THEN
    UPDATE public.budget_line bl
    SET amount = item.amount,
        original_amount = item.original_amount
    FROM jsonb_to_recordset(p_budget_lines) AS item(id uuid, amount text, original_amount text)
    WHERE bl.id = item.id
      AND EXISTS (
        SELECT 1 FROM public.monthly_budget mb
        WHERE mb.id = bl.budget_id AND mb.user_id = p_user_id
      );

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected THEN
      RAISE EXCEPTION 'rekey: budget_line expected % rows, got %', v_expected, v_rows
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- transaction.amount + original_amount (propriété via monthly_budget)
  v_expected := jsonb_array_length(p_transactions);
  IF v_expected > 0 THEN
    UPDATE public.transaction t
    SET amount = item.amount,
        original_amount = item.original_amount
    FROM jsonb_to_recordset(p_transactions) AS item(id uuid, amount text, original_amount text)
    WHERE t.id = item.id
      AND EXISTS (
        SELECT 1 FROM public.monthly_budget mb
        WHERE mb.id = t.budget_id AND mb.user_id = p_user_id
      );

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected THEN
      RAISE EXCEPTION 'rekey: transaction expected % rows, got %', v_expected, v_rows
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- template_line.amount + original_amount (propriété via template)
  v_expected := jsonb_array_length(p_template_lines);
  IF v_expected > 0 THEN
    UPDATE public.template_line tl
    SET amount = item.amount,
        original_amount = item.original_amount
    FROM jsonb_to_recordset(p_template_lines) AS item(id uuid, amount text, original_amount text)
    WHERE tl.id = item.id
      AND EXISTS (
        SELECT 1 FROM public.template tpl
        WHERE tpl.id = tl.template_id AND tpl.user_id = p_user_id
      );

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected THEN
      RAISE EXCEPTION 'rekey: template_line expected % rows, got %', v_expected, v_rows
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- savings_goal.target_amount + original_target_amount + initial_amount
  v_expected := jsonb_array_length(p_savings_goals);
  IF v_expected > 0 THEN
    UPDATE public.savings_goal sg
    SET target_amount = item.target_amount,
        original_target_amount = item.original_target_amount,
        initial_amount = item.initial_amount
    FROM jsonb_to_recordset(p_savings_goals) AS item(id uuid, target_amount text, original_target_amount text, initial_amount text)
    WHERE sg.id = item.id
      AND sg.user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected THEN
      RAISE EXCEPTION 'rekey: savings_goal expected % rows, got %', v_expected, v_rows
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- monthly_budget.ending_balance
  v_expected := jsonb_array_length(p_monthly_budgets);
  IF v_expected > 0 THEN
    UPDATE public.monthly_budget mb
    SET ending_balance = item.ending_balance
    FROM jsonb_to_recordset(p_monthly_budgets) AS item(id uuid, ending_balance text)
    WHERE mb.id = item.id
      AND mb.user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected THEN
      RAISE EXCEPTION 'rekey: monthly_budget expected % rows, got %', v_expected, v_rows
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- key_check (atomique avec les updates de données ci-dessus)
  IF p_key_check IS NOT NULL THEN
    UPDATE public.user_encryption_key
    SET key_check = p_key_check, updated_at = now()
    WHERE user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 1 THEN
      RAISE EXCEPTION 'rekey: key_check update expected 1 row, got %', v_rows
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
END;
$$;

ALTER FUNCTION "public"."rekey_user_encrypted_data_core"("p_user_id" "uuid", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."rekey_user_encrypted_data_with_asset_snapshots"("p_user_id" "uuid", "p_asset_snapshots" "jsonb" DEFAULT '[]'::"jsonb", "p_plan_withdrawals" "jsonb" DEFAULT '[]'::"jsonb", "p_budget_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_transactions" "jsonb" DEFAULT '[]'::"jsonb", "p_template_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_savings_goals" "jsonb" DEFAULT '[]'::"jsonb", "p_monthly_budgets" "jsonb" DEFAULT '[]'::"jsonb", "p_key_check" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  LOCK TABLE public.savings_goal_plan_withdrawal
    IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.asset_snapshot IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.user_reconciliation IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (
    SELECT 1
    FROM public.user_reconciliation r
    WHERE r.user_id = p_user_id AND r.starting_amount IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'rekey: starting amount requires v4'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.rekey_user_encrypted_data_with_starting_amount(
    p_user_id,
    NULL,
    p_asset_snapshots,
    p_plan_withdrawals,
    p_budget_lines,
    p_transactions,
    p_template_lines,
    p_savings_goals,
    p_monthly_budgets,
    p_key_check
  );
END;
$$;

ALTER FUNCTION "public"."rekey_user_encrypted_data_with_asset_snapshots"("p_user_id" "uuid", "p_asset_snapshots" "jsonb", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."rekey_user_encrypted_data_with_plan_withdrawals"("p_user_id" "uuid", "p_plan_withdrawals" "jsonb" DEFAULT '[]'::"jsonb", "p_budget_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_transactions" "jsonb" DEFAULT '[]'::"jsonb", "p_template_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_savings_goals" "jsonb" DEFAULT '[]'::"jsonb", "p_monthly_budgets" "jsonb" DEFAULT '[]'::"jsonb", "p_key_check" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  LOCK TABLE public.savings_goal_plan_withdrawal
    IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.asset_snapshot IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.user_reconciliation IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (
    SELECT 1
    FROM public.user_reconciliation r
    WHERE r.user_id = p_user_id AND r.starting_amount IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'rekey: starting amount requires v4'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.asset_snapshot s
    WHERE s.user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'rekey: asset snapshot requires v3'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.rekey_user_encrypted_data_with_starting_amount(
    p_user_id,
    NULL,
    '[]'::jsonb,
    p_plan_withdrawals,
    p_budget_lines,
    p_transactions,
    p_template_lines,
    p_savings_goals,
    p_monthly_budgets,
    p_key_check
  );
END;
$$;

ALTER FUNCTION "public"."rekey_user_encrypted_data_with_plan_withdrawals"("p_user_id" "uuid", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."rekey_user_encrypted_data_with_starting_amount"("p_user_id" "uuid", "p_starting_amount" "text" DEFAULT NULL::"text", "p_asset_snapshots" "jsonb" DEFAULT '[]'::"jsonb", "p_plan_withdrawals" "jsonb" DEFAULT '[]'::"jsonb", "p_budget_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_transactions" "jsonb" DEFAULT '[]'::"jsonb", "p_template_lines" "jsonb" DEFAULT '[]'::"jsonb", "p_savings_goals" "jsonb" DEFAULT '[]'::"jsonb", "p_monthly_budgets" "jsonb" DEFAULT '[]'::"jsonb", "p_key_check" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_expected_plans integer := jsonb_array_length(p_plan_withdrawals);
  v_expected_snapshots integer := jsonb_array_length(p_asset_snapshots);
  v_expected_amounts integer := (p_starting_amount IS NOT NULL)::integer;
  v_rows integer;
BEGIN
  LOCK TABLE public.savings_goal_plan_withdrawal
    IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.asset_snapshot IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.user_reconciliation IN SHARE ROW EXCLUSIVE MODE;

  -- The shared historical core deliberately receives no canary. key_check is
  -- written only after the three newer tables have passed their assertions.
  PERFORM public.rekey_user_encrypted_data_core(
    p_user_id,
    p_budget_lines,
    p_transactions,
    p_template_lines,
    p_savings_goals,
    p_monthly_budgets,
    NULL
  );

  -- The backend read its payload before these locks existed, so a row
  -- committed in between would otherwise keep its old-DEK ciphertext while
  -- key_check moves on. Under the lock the count is authoritative, and
  -- key_check is still unwritten, so a stale payload fails the whole rekey.
  SELECT count(*) INTO v_rows
  FROM public.savings_goal_plan_withdrawal w
  WHERE w.user_id = p_user_id;
  IF v_rows <> v_expected_plans THEN
    RAISE EXCEPTION 'rekey: savings_goal_plan_withdrawal holds % rows, payload carries %',
      v_rows, v_expected_plans USING ERRCODE = 'P0001';
  END IF;

  IF v_expected_plans > 0 THEN
    UPDATE public.savings_goal_plan_withdrawal w
    SET amount = item.amount
    FROM jsonb_to_recordset(p_plan_withdrawals)
      AS item(id uuid, amount text)
    WHERE w.id = item.id AND w.user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected_plans THEN
      RAISE EXCEPTION 'rekey: savings_goal_plan_withdrawal expected % rows, got %',
        v_expected_plans, v_rows USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT count(*) INTO v_rows
  FROM public.asset_snapshot s
  WHERE s.user_id = p_user_id;
  IF v_rows <> v_expected_snapshots THEN
    RAISE EXCEPTION 'rekey: asset_snapshot holds % rows, payload carries %',
      v_rows, v_expected_snapshots USING ERRCODE = 'P0001';
  END IF;

  IF v_expected_snapshots > 0 THEN
    UPDATE public.asset_snapshot s
    SET value = item.value
    FROM jsonb_to_recordset(p_asset_snapshots)
      AS item(id uuid, value text)
    WHERE s.id = item.id AND s.user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expected_snapshots THEN
      RAISE EXCEPTION 'rekey: asset_snapshot expected % rows, got %',
        v_expected_snapshots, v_rows USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- One row per person, keyed by p_user_id: the payload carries its starting
  -- amount or NULL, and the count under the lock catches a stale read.
  SELECT count(*) INTO v_rows
  FROM public.user_reconciliation r
  WHERE r.user_id = p_user_id AND r.starting_amount IS NOT NULL;
  IF v_rows <> v_expected_amounts THEN
    RAISE EXCEPTION 'rekey: user_reconciliation holds % starting amounts, payload carries %',
      v_rows, v_expected_amounts USING ERRCODE = 'P0001';
  END IF;

  IF v_expected_amounts > 0 THEN
    UPDATE public.user_reconciliation r
    SET starting_amount = p_starting_amount
    WHERE r.user_id = p_user_id;
  END IF;

  IF p_key_check IS NOT NULL THEN
    UPDATE public.user_encryption_key
    SET key_check = p_key_check, updated_at = now()
    WHERE user_id = p_user_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 1 THEN
      RAISE EXCEPTION 'rekey: key_check update expected 1 row, got %', v_rows
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
END;
$$;

ALTER FUNCTION "public"."rekey_user_encrypted_data_with_starting_amount"("p_user_id" "uuid", "p_starting_amount" "text", "p_asset_snapshots" "jsonb", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."replace_budget_line_tags"("p_budget_line_id" "uuid", "p_tag_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  DELETE FROM budget_line_tag
  WHERE budget_line_id = p_budget_line_id;

  INSERT INTO budget_line_tag (budget_line_id, tag_id)
  SELECT p_budget_line_id, tag_id
  FROM unnest(p_tag_ids) AS tag_id;
END;
$$;

ALTER FUNCTION "public"."replace_budget_line_tags"("p_budget_line_id" "uuid", "p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."replace_template_line_tags"("p_template_line_id" "uuid", "p_tag_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  DELETE FROM template_line_tag
  WHERE template_line_id = p_template_line_id;

  INSERT INTO template_line_tag (template_line_id, tag_id)
  SELECT p_template_line_id, tag_id
  FROM unnest(p_tag_ids) AS tag_id;
END;
$$;

ALTER FUNCTION "public"."replace_template_line_tags"("p_template_line_id" "uuid", "p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."replace_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  DELETE FROM transaction_tag
  WHERE transaction_id = p_transaction_id;

  INSERT INTO transaction_tag (transaction_id, tag_id)
  SELECT p_transaction_id, tag_id
  FROM unnest(p_tag_ids) AS tag_id;
END;
$$;

ALTER FUNCTION "public"."replace_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."snapshot_dismissed_asset_suggestion"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  -- Invoker rights: the snapshot RLS lets the owner insert their own row.
  INSERT INTO public.asset_snapshot (user_id, asset_id, value, recorded_at)
  SELECT NEW.user_id, NEW.id, latest.value, NEW.suggestion_dismissed_at
  FROM public.asset_latest_snapshot latest
  WHERE latest.asset_id = NEW.id
    AND latest.recorded_at < NEW.suggestion_dismissed_at;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."snapshot_dismissed_asset_suggestion"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."stamp_asset_suggestion_dismissal"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NEW.suggestion_dismissed_at IS NOT NULL
    AND NEW.suggestion_dismissed_at IS DISTINCT FROM OLD.suggestion_dismissed_at
  THEN
    NEW.suggestion_dismissed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."stamp_asset_suggestion_dismissal"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sync_savings_goal_withdrawal_name"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name THEN
    UPDATE public.transaction
    SET source_savings_goal_name = NEW.name
    WHERE source_savings_goal_id = NEW.id;

    UPDATE public.budget_line
    SET source_savings_goal_name = NEW.name
    WHERE source_savings_goal_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."sync_savings_goal_withdrawal_name"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."toggle_budget_line_check"("p_budget_line_id" "uuid") RETURNS "public"."budget_line"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_now timestamptz := now();
  v_current_checked_at timestamptz;
  v_new_checked_at timestamptz;
  v_result public.budget_line;
BEGIN
  -- Get current checked_at to determine toggle direction
  -- Ownership verified via monthly_budget.user_id (same as RLS policy)
  -- FOR UPDATE locks the row to prevent concurrent toggle race conditions
  SELECT bl.checked_at INTO v_current_checked_at
  FROM public.budget_line bl
  JOIN public.monthly_budget mb ON mb.id = bl.budget_id
  WHERE bl.id = p_budget_line_id
    AND mb.user_id = auth.uid()
  FOR UPDATE OF bl;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Budget line not found or access denied';
  END IF;

  -- Toggle: if checked → uncheck (NULL), if unchecked → check (now)
  IF v_current_checked_at IS NOT NULL THEN
    v_new_checked_at := NULL;
  ELSE
    v_new_checked_at := v_now;
  END IF;

  -- Update budget line only (no cascade to transactions)
  UPDATE public.budget_line
  SET checked_at = v_new_checked_at,
      updated_at = v_now
  WHERE id = p_budget_line_id;

  -- Return updated budget line
  SELECT * INTO v_result
  FROM public.budget_line
  WHERE id = p_budget_line_id;

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."toggle_budget_line_check"("p_budget_line_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."toggle_transaction_check"("p_transaction_id" "uuid") RETURNS "public"."transaction"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_now timestamptz := now();
  v_current_checked_at timestamptz;
  v_new_checked_at timestamptz;
  v_result public.transaction;
BEGIN
  -- Get current checked_at to determine toggle direction.
  -- Ownership verified via monthly_budget.user_id (same as RLS policy).
  -- FOR UPDATE locks the row to prevent concurrent toggle races.
  SELECT t.checked_at INTO v_current_checked_at
  FROM public.transaction t
  JOIN public.monthly_budget mb ON mb.id = t.budget_id
  WHERE t.id = p_transaction_id
    AND mb.user_id = auth.uid()
  FOR UPDATE OF t;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found or access denied';
  END IF;

  -- Toggle: if checked → uncheck (NULL), if unchecked → check (now)
  IF v_current_checked_at IS NOT NULL THEN
    v_new_checked_at := NULL;
  ELSE
    v_new_checked_at := v_now;
  END IF;

  UPDATE public.transaction
  SET checked_at = v_new_checked_at,
      updated_at = v_now
  WHERE id = p_transaction_id;

  SELECT * INTO v_result
  FROM public.transaction
  WHERE id = p_transaction_id;

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."toggle_transaction_check"("p_transaction_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_budget_line_with_tags"("p_budget_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) RETURNS "public"."budget_line"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  current_row public.budget_line%ROWTYPE;
  patched_row public.budget_line%ROWTYPE;
BEGIN
  SELECT source.*
  INTO current_row
  FROM public.budget_line AS source
  WHERE source.id = p_budget_line_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Budget line not found' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(p_patch, '{}'::jsonb) <> '{}'::jsonb THEN
    SELECT populated.*
    INTO patched_row
    FROM jsonb_populate_record(current_row, p_patch) AS populated;

    UPDATE public.budget_line AS target
    SET
      template_line_id = patched_row.template_line_id,
      savings_goal_id = patched_row.savings_goal_id,
      asset_id = patched_row.asset_id,
      account_id = patched_row.account_id,
      name = patched_row.name,
      amount = patched_row.amount,
      original_amount = patched_row.original_amount,
      original_currency = patched_row.original_currency,
      target_currency = patched_row.target_currency,
      exchange_rate = patched_row.exchange_rate,
      kind = patched_row.kind,
      recurrence = patched_row.recurrence,
      is_manually_adjusted = patched_row.is_manually_adjusted,
      checked_at = patched_row.checked_at,
      updated_at = patched_row.updated_at
    WHERE target.id = p_budget_line_id
    RETURNING target.* INTO current_row;
  END IF;

  DELETE FROM public.budget_line_tag AS link
  WHERE link.budget_line_id = p_budget_line_id;

  INSERT INTO public.budget_line_tag (budget_line_id, tag_id)
  SELECT p_budget_line_id, tag_id
  FROM unnest(COALESCE(p_tag_ids, ARRAY[]::uuid[])) AS tag_id;

  RETURN current_row;
END;
$$;

ALTER FUNCTION "public"."update_budget_line_with_tags"("p_budget_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint, "p_patch" "jsonb", "p_tag_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS "public"."transaction"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_goal_id uuid;
  v_goal_name text;
  v_current public.transaction%ROWTYPE;
  v_patched public.transaction%ROWTYPE;
  v_row public.transaction%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'P0001';
  END IF;

  SELECT tx.source_savings_goal_id
  INTO v_goal_id
  FROM public.transaction tx
  JOIN public.monthly_budget mb ON mb.id = tx.budget_id
  WHERE tx.id = p_transaction_id AND mb.user_id = v_uid;

  IF v_goal_id IS NULL THEN
    RAISE EXCEPTION 'Savings goal withdrawal not found' USING ERRCODE = 'P0001';
  END IF;

  -- Goal lock first, transaction row lock second: same order as every other
  -- savings-goal RPC, so concurrent writers queue instead of deadlocking.
  v_goal_name := public.lock_savings_goal_for_withdrawal(
    v_goal_id,
    p_expected_revision
  );

  SELECT source.*
  INTO v_current
  FROM public.transaction AS source
  WHERE source.id = p_transaction_id
  FOR UPDATE;

  IF v_current.source_savings_goal_id IS DISTINCT FROM v_goal_id THEN
    RAISE EXCEPTION 'Savings goal withdrawal source changed'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.assert_savings_goal_withdrawal_tags(p_tag_ids);

  SELECT populated.*
  INTO v_patched
  FROM jsonb_populate_record(v_current, COALESCE(p_patch, '{}'::jsonb)) AS populated;

  IF v_patched.kind IS DISTINCT FROM 'income'::public.transaction_kind THEN
    RAISE EXCEPTION 'Savings goal withdrawal must be an income'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_patched.budget_line_id IS DISTINCT FROM v_current.budget_line_id THEN
    RAISE EXCEPTION 'Savings goal withdrawal allocation is immutable'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_patched.budget_id IS DISTINCT FROM v_current.budget_id THEN
    PERFORM 1
    FROM public.monthly_budget mb
    WHERE mb.id = v_patched.budget_id AND mb.user_id = v_uid;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Budget access denied' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE public.transaction AS target
  SET
    budget_id = v_patched.budget_id,
    account_id = v_patched.account_id,
    name = v_patched.name,
    amount = v_patched.amount,
    original_amount = v_patched.original_amount,
    original_currency = v_patched.original_currency,
    target_currency = v_patched.target_currency,
    exchange_rate = v_patched.exchange_rate,
    transaction_date = v_patched.transaction_date,
    checked_at = v_patched.checked_at,
    source_savings_goal_name = v_goal_name,
    updated_at = now()
  WHERE target.id = p_transaction_id
  RETURNING target.* INTO v_row;

  IF p_tag_ids IS NOT NULL THEN
    DELETE FROM public.transaction_tag AS link
    WHERE link.transaction_id = p_transaction_id;

    INSERT INTO public.transaction_tag (transaction_id, tag_id)
    SELECT p_transaction_id, tag_id
    FROM unnest(p_tag_ids) AS tag_id;
  END IF;

  RETURN v_row;
END;
$$;

ALTER FUNCTION "public"."update_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint, "p_patch" "jsonb", "p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."template_line" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "template_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "recurrence" "public"."transaction_recurrence" NOT NULL,
    "kind" "public"."transaction_kind" NOT NULL,
    "amount" "text",
    "original_amount" "text",
    "original_currency" character varying(3),
    "target_currency" character varying(3),
    "exchange_rate" numeric(18,8),
    "savings_goal_id" "uuid",
    "asset_id" "uuid",
    "account_id" "uuid",
    CONSTRAINT "fx_metadata_coherent" CHECK (((("target_currency" IS NULL) AND ("original_amount" IS NULL) AND ("original_currency" IS NULL) AND ("exchange_rate" IS NULL)) OR (("target_currency" IS NOT NULL) AND ("original_currency" IS NULL) AND ("original_amount" IS NULL) AND ("exchange_rate" IS NULL)) OR (("target_currency" IS NOT NULL) AND ("original_currency" IS NOT NULL) AND ("original_amount" IS NOT NULL) AND ("exchange_rate" IS NOT NULL) AND (("original_currency")::"text" <> ("target_currency")::"text")))),
    CONSTRAINT "template_line_account_not_asset" CHECK (("account_id" <> "asset_id"))
);

ALTER TABLE "public"."template_line" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_template_line_with_tags"("p_template_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) RETURNS "public"."template_line"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  current_row public.template_line%ROWTYPE;
  patched_row public.template_line%ROWTYPE;
BEGIN
  SELECT source.*
  INTO current_row
  FROM public.template_line AS source
  WHERE source.id = p_template_line_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template line not found' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(p_patch, '{}'::jsonb) <> '{}'::jsonb THEN
    SELECT populated.*
    INTO patched_row
    FROM jsonb_populate_record(current_row, p_patch) AS populated;

    UPDATE public.template_line AS target
    SET
      savings_goal_id = patched_row.savings_goal_id,
      asset_id = patched_row.asset_id,
      account_id = patched_row.account_id,
      name = patched_row.name,
      amount = patched_row.amount,
      original_amount = patched_row.original_amount,
      original_currency = patched_row.original_currency,
      target_currency = patched_row.target_currency,
      exchange_rate = patched_row.exchange_rate,
      kind = patched_row.kind,
      recurrence = patched_row.recurrence,
      description = patched_row.description,
      updated_at = patched_row.updated_at
    WHERE target.id = p_template_line_id
    RETURNING target.* INTO current_row;
  END IF;

  DELETE FROM public.template_line_tag AS link
  WHERE link.template_line_id = p_template_line_id;

  INSERT INTO public.template_line_tag (template_line_id, tag_id)
  SELECT p_template_line_id, tag_id
  FROM unnest(COALESCE(p_tag_ids, ARRAY[]::uuid[])) AS tag_id;

  RETURN current_row;
END;
$$;

ALTER FUNCTION "public"."update_template_line_with_tags"("p_template_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_transaction_with_tags"("p_transaction_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) RETURNS "public"."transaction"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  current_row public.transaction%ROWTYPE;
  patched_row public.transaction%ROWTYPE;
BEGIN
  SELECT source.*
  INTO current_row
  FROM public.transaction AS source
  WHERE source.id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(p_patch, '{}'::jsonb) <> '{}'::jsonb THEN
    SELECT populated.*
    INTO patched_row
    FROM jsonb_populate_record(current_row, p_patch) AS populated;

    UPDATE public.transaction AS target
    SET
      account_id = patched_row.account_id,
      name = patched_row.name,
      amount = patched_row.amount,
      original_amount = patched_row.original_amount,
      original_currency = patched_row.original_currency,
      target_currency = patched_row.target_currency,
      exchange_rate = patched_row.exchange_rate,
      kind = patched_row.kind,
      transaction_date = patched_row.transaction_date,
      checked_at = patched_row.checked_at,
      updated_at = patched_row.updated_at
    WHERE target.id = p_transaction_id
    RETURNING target.* INTO current_row;
  END IF;

  DELETE FROM public.transaction_tag AS link
  WHERE link.transaction_id = p_transaction_id;

  INSERT INTO public.transaction_tag (transaction_id, tag_id)
  SELECT p_transaction_id, tag_id
  FROM unnest(COALESCE(p_tag_ids, ARRAY[]::uuid[])) AS tag_id;

  RETURN current_row;
END;
$$;

ALTER FUNCTION "public"."update_transaction_with_tags"("p_transaction_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asset_category" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "asset_category_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 30)))
);

ALTER TABLE "public"."asset_category" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asset_snapshot" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "asset_id" "uuid" NOT NULL,
    "value" "text" NOT NULL,
    "recorded_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "asset_snapshot_value_check" CHECK (("btrim"("value") <> ''::"text"))
);

ALTER TABLE "public"."asset_snapshot" OWNER TO "postgres";

CREATE OR REPLACE VIEW "public"."asset_latest_snapshot" WITH ("security_invoker"='true') AS
 SELECT DISTINCT ON ("asset_id") "asset_id",
    "user_id",
    "value",
    "recorded_at"
   FROM "public"."asset_snapshot"
  ORDER BY "asset_id", "recorded_at" DESC, "id";

ALTER VIEW "public"."asset_latest_snapshot" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."budget_line_tag" (
    "budget_line_id" "uuid" NOT NULL,
    "tag_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."budget_line_tag" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."mcp_activity" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "connection_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "tool" "text" NOT NULL,
    "outcome" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "mcp_activity_outcome_check" CHECK (("outcome" = ANY (ARRAY['ok'::"text", 'error'::"text"])))
);

ALTER TABLE "public"."mcp_activity" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."mcp_connection" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "client_id" "text" NOT NULL,
    "client_name" "text" NOT NULL,
    "mode" "text" NOT NULL,
    "wrapped_client_key" "text",
    "authorized_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "revoked_at" timestamp with time zone,
    "generation" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "encrypted_upstream" "text",
    "grant_expires_at" timestamp with time zone,
    CONSTRAINT "mcp_connection_mode_check" CHECK (("mode" = ANY (ARRAY['read'::"text", 'read_write'::"text"])))
);

ALTER TABLE "public"."mcp_connection" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."mcp_oauth_authorization" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "client_id" "text" NOT NULL,
    "redirect_uri" "text" NOT NULL,
    "resource" "text" NOT NULL,
    "challenge" "text" NOT NULL,
    "state" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "expires_at" timestamp with time zone DEFAULT ("now"() + '00:10:00'::interval) NOT NULL,
    "connection_id" "uuid",
    "generation" "uuid",
    "code_hash" "text",
    CONSTRAINT "mcp_oauth_authorization_challenge_check" CHECK (("challenge" ~ '^[A-Za-z0-9_-]{43}$'::"text")),
    CONSTRAINT "mcp_oauth_authorization_code_hash_check" CHECK (("code_hash" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "mcp_oauth_authorization_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approving'::"text", 'authorized'::"text", 'consumed'::"text", 'denied'::"text"])))
);

ALTER TABLE "public"."mcp_oauth_authorization" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."mcp_oauth_client" (
    "id" "text" NOT NULL,
    "encrypted_metadata" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."mcp_oauth_client" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."mcp_oauth_token" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "connection_id" "uuid" NOT NULL,
    "generation" "uuid" NOT NULL,
    "access_hash" "text" NOT NULL,
    "refresh_hash" "text" NOT NULL,
    "access_expires_at" timestamp with time zone NOT NULL,
    "refresh_expires_at" timestamp with time zone NOT NULL,
    "consumed_at" timestamp with time zone,
    "replaced_at" timestamp with time zone,
    CONSTRAINT "mcp_oauth_token_access_hash_check" CHECK (("access_hash" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "mcp_oauth_token_refresh_hash_check" CHECK (("refresh_hash" ~ '^[0-9a-f]{64}$'::"text"))
);

ALTER TABLE "public"."mcp_oauth_token" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."monthly_budget" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "month" integer NOT NULL,
    "year" integer NOT NULL,
    "description" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "user_id" "uuid",
    "template_id" "uuid" NOT NULL,
    "ending_balance" "text",
    CONSTRAINT "budgets_month_check" CHECK ((("month" >= 1) AND ("month" <= 12))),
    CONSTRAINT "budgets_year_check" CHECK (("year" >= 1900))
);

ALTER TABLE "public"."monthly_budget" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."savings_goal" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "target_date" "date",
    "priority" "public"."priority_level",
    "status" "public"."savings_goal_status" DEFAULT 'ACTIVE'::"public"."savings_goal_status" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "target_amount" "text",
    "original_target_amount" "text",
    "original_currency" character varying(3),
    "target_currency" character varying(3),
    "exchange_rate" numeric(18,8),
    "initial_amount" "text",
    "start_date" "date",
    "balance_revision" bigint DEFAULT 0 NOT NULL,
    CONSTRAINT "fx_metadata_coherent" CHECK (((("target_currency" IS NULL) AND ("original_target_amount" IS NULL) AND ("original_currency" IS NULL) AND ("exchange_rate" IS NULL)) OR (("target_currency" IS NOT NULL) AND ("original_currency" IS NULL) AND ("original_target_amount" IS NULL) AND ("exchange_rate" IS NULL)) OR (("target_currency" IS NOT NULL) AND ("original_currency" IS NOT NULL) AND ("original_target_amount" IS NOT NULL) AND ("exchange_rate" IS NOT NULL) AND (("original_currency")::"text" <> ("target_currency")::"text"))))
);

ALTER TABLE "public"."savings_goal" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."savings_goal_plan_withdrawal" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "savings_goal_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "month" smallint NOT NULL,
    "year" integer NOT NULL,
    "amount" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "savings_goal_plan_withdrawal_amount_check" CHECK (("btrim"("amount") <> ''::"text")),
    CONSTRAINT "savings_goal_plan_withdrawal_month_check" CHECK ((("month" >= 1) AND ("month" <= 12))),
    CONSTRAINT "savings_goal_plan_withdrawal_year_check" CHECK ((("year" >= 1) AND ("year" <= 9999)))
);

ALTER TABLE "public"."savings_goal_plan_withdrawal" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."tag" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tag_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 30)))
);

ALTER TABLE "public"."tag" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."template" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "is_default" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."template" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."template_line_tag" (
    "template_line_id" "uuid" NOT NULL,
    "tag_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."template_line_tag" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."transaction_import_fingerprint" (
    "fingerprint" "text" NOT NULL,
    "budget_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "transaction_import_fingerprint_fingerprint_check" CHECK (("fingerprint" ~ '^[0-9a-f]{64}$'::"text"))
);

ALTER TABLE "public"."transaction_import_fingerprint" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."transaction_tag" (
    "transaction_id" "uuid" NOT NULL,
    "tag_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."transaction_tag" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."user_default_account" (
    "user_id" "uuid" NOT NULL,
    "asset_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."user_default_account" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."user_encryption_key" (
    "user_id" "uuid" NOT NULL,
    "salt" "text" NOT NULL,
    "kdf_iterations" integer DEFAULT 600000 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "wrapped_dek" "text",
    "key_check" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_encryption_key_kdf_iterations_check" CHECK ((("kdf_iterations" >= 100000) AND ("kdf_iterations" <= 5000000)))
);

ALTER TABLE "public"."user_encryption_key" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."user_feedback" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "overall_rating" smallint NOT NULL,
    "onboarding" smallint,
    "budget_clarity" smallint,
    "current_month" smallint,
    "future_planning" smallint,
    "home_clarity" smallint,
    "comment" "text",
    "app_version" "text" NOT NULL,
    "ios_version" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "platform" "text" DEFAULT 'ios'::"text" NOT NULL,
    CONSTRAINT "user_feedback_app_version_check" CHECK ((("char_length"("app_version") >= 1) AND ("char_length"("app_version") <= 32))),
    CONSTRAINT "user_feedback_budget_clarity_check" CHECK ((("budget_clarity" >= 1) AND ("budget_clarity" <= 5))),
    CONSTRAINT "user_feedback_comment_check" CHECK ((("comment" IS NULL) OR (("char_length"("comment") >= 1) AND ("char_length"("comment") <= 1000)))),
    CONSTRAINT "user_feedback_current_month_check" CHECK ((("current_month" >= 1) AND ("current_month" <= 5))),
    CONSTRAINT "user_feedback_future_planning_check" CHECK ((("future_planning" >= 1) AND ("future_planning" <= 5))),
    CONSTRAINT "user_feedback_home_clarity_check" CHECK ((("home_clarity" >= 1) AND ("home_clarity" <= 5))),
    CONSTRAINT "user_feedback_ios_version_check" CHECK ((("char_length"("ios_version") >= 1) AND ("char_length"("ios_version") <= 32))),
    CONSTRAINT "user_feedback_ios_version_required" CHECK ((("platform" <> 'ios'::"text") OR ("ios_version" IS NOT NULL))),
    CONSTRAINT "user_feedback_onboarding_check" CHECK ((("onboarding" >= 1) AND ("onboarding" <= 5))),
    CONSTRAINT "user_feedback_overall_rating_check" CHECK ((("overall_rating" >= 1) AND ("overall_rating" <= 5))),
    CONSTRAINT "user_feedback_platform_check" CHECK (("platform" = ANY (ARRAY['ios'::"text", 'web'::"text", 'android'::"text"])))
);

ALTER TABLE "public"."user_feedback" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."user_locale_preference" (
    "user_id" "uuid" NOT NULL,
    "locale" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_locale_preference_locale_check" CHECK (("locale" = ANY (ARRAY['fr'::"text", 'en'::"text", 'de'::"text", 'it'::"text"])))
);

ALTER TABLE "public"."user_locale_preference" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."user_reconciliation" (
    "user_id" "uuid" NOT NULL,
    "starting_amount" "text",
    "last_completed_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_reconciliation_starting_amount_check" CHECK (("btrim"("starting_amount") <> ''::"text"))
);

ALTER TABLE "public"."user_reconciliation" OWNER TO "postgres";

ALTER TABLE ONLY "public"."asset_category"
    ADD CONSTRAINT "asset_category_id_user_id_key" UNIQUE ("id", "user_id");

ALTER TABLE ONLY "public"."asset_category"
    ADD CONSTRAINT "asset_category_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asset"
    ADD CONSTRAINT "asset_id_user_id_key" UNIQUE ("id", "user_id");

ALTER TABLE ONLY "public"."asset"
    ADD CONSTRAINT "asset_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asset_snapshot"
    ADD CONSTRAINT "asset_snapshot_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."budget_line"
    ADD CONSTRAINT "budget_line_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."budget_line_tag"
    ADD CONSTRAINT "budget_line_tag_pkey" PRIMARY KEY ("budget_line_id", "tag_id");

ALTER TABLE ONLY "public"."template"
    ADD CONSTRAINT "budget_templates_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."monthly_budget"
    ADD CONSTRAINT "budgets_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."mcp_activity"
    ADD CONSTRAINT "mcp_activity_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."mcp_connection"
    ADD CONSTRAINT "mcp_connection_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."mcp_connection"
    ADD CONSTRAINT "mcp_connection_user_id_client_id_key" UNIQUE ("user_id", "client_id");

ALTER TABLE ONLY "public"."mcp_oauth_authorization"
    ADD CONSTRAINT "mcp_oauth_authorization_code_hash_key" UNIQUE ("code_hash");

ALTER TABLE ONLY "public"."mcp_oauth_authorization"
    ADD CONSTRAINT "mcp_oauth_authorization_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."mcp_oauth_client"
    ADD CONSTRAINT "mcp_oauth_client_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."mcp_oauth_token"
    ADD CONSTRAINT "mcp_oauth_token_access_hash_key" UNIQUE ("access_hash");

ALTER TABLE ONLY "public"."mcp_oauth_token"
    ADD CONSTRAINT "mcp_oauth_token_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."mcp_oauth_token"
    ADD CONSTRAINT "mcp_oauth_token_refresh_hash_key" UNIQUE ("refresh_hash");

ALTER TABLE ONLY "public"."savings_goal"
    ADD CONSTRAINT "savings_goal_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."savings_goal_plan_withdrawal"
    ADD CONSTRAINT "savings_goal_plan_withdrawal_period_unique" UNIQUE ("savings_goal_id", "year", "month");

ALTER TABLE ONLY "public"."savings_goal_plan_withdrawal"
    ADD CONSTRAINT "savings_goal_plan_withdrawal_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."tag"
    ADD CONSTRAINT "tag_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."template_line_tag"
    ADD CONSTRAINT "template_line_tag_pkey" PRIMARY KEY ("template_line_id", "tag_id");

ALTER TABLE ONLY "public"."template_line"
    ADD CONSTRAINT "template_transactions_pkey" PRIMARY KEY ("id");

ALTER TABLE "public"."transaction"
    ADD CONSTRAINT "transaction_import_fingerprint_format" CHECK ((("import_fingerprint" IS NULL) OR ("import_fingerprint" ~ '^[0-9a-f]{64}$'::"text"))) NOT VALID;

ALTER TABLE ONLY "public"."transaction_import_fingerprint"
    ADD CONSTRAINT "transaction_import_fingerprint_pkey" PRIMARY KEY ("fingerprint");

ALTER TABLE ONLY "public"."transaction"
    ADD CONSTRAINT "transaction_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."transaction_tag"
    ADD CONSTRAINT "transaction_tag_pkey" PRIMARY KEY ("transaction_id", "tag_id");

ALTER TABLE ONLY "public"."monthly_budget"
    ADD CONSTRAINT "unique_month_year_per_user" UNIQUE ("month", "year", "user_id");

ALTER TABLE ONLY "public"."user_default_account"
    ADD CONSTRAINT "user_default_account_pkey" PRIMARY KEY ("user_id");

ALTER TABLE ONLY "public"."user_encryption_key"
    ADD CONSTRAINT "user_encryption_key_pkey" PRIMARY KEY ("user_id");

ALTER TABLE ONLY "public"."user_feedback"
    ADD CONSTRAINT "user_feedback_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."user_locale_preference"
    ADD CONSTRAINT "user_locale_preference_pkey" PRIMARY KEY ("user_id");

ALTER TABLE ONLY "public"."user_reconciliation"
    ADD CONSTRAINT "user_reconciliation_pkey" PRIMARY KEY ("user_id");

CREATE UNIQUE INDEX "asset_category_user_id_name_lower_idx" ON "public"."asset_category" USING "btree" ("user_id", "lower"(NORMALIZE("name", NFC)));

CREATE INDEX "asset_snapshot_asset_id_recorded_at_idx" ON "public"."asset_snapshot" USING "btree" ("asset_id", "recorded_at" DESC);

CREATE INDEX "asset_snapshot_user_id_idx" ON "public"."asset_snapshot" USING "btree" ("user_id");

CREATE INDEX "asset_user_id_category_id_idx" ON "public"."asset" USING "btree" ("user_id", "category_id");

CREATE INDEX "budget_line_source_savings_goal_idx" ON "public"."budget_line" USING "btree" ("source_savings_goal_id") WHERE ("source_savings_goal_id" IS NOT NULL);

CREATE UNIQUE INDEX "budget_line_unique_savings_goal_plan_adjustment" ON "public"."budget_line" USING "btree" ("source_savings_goal_id", "budget_id") WHERE "is_savings_goal_plan_adjustment";

CREATE INDEX "budgets_user_id_idx" ON "public"."monthly_budget" USING "btree" ("user_id");

CREATE INDEX "idx_budget_line_account_id" ON "public"."budget_line" USING "btree" ("account_id") WHERE ("account_id" IS NOT NULL);

CREATE INDEX "idx_budget_line_asset_id" ON "public"."budget_line" USING "btree" ("asset_id") WHERE ("asset_id" IS NOT NULL);

CREATE INDEX "idx_budget_line_budget_id" ON "public"."budget_line" USING "btree" ("budget_id");

CREATE INDEX "idx_budget_line_name_trgm" ON "public"."budget_line" USING "gin" ("name" "extensions"."gin_trgm_ops");

CREATE INDEX "idx_budget_line_savings_goal_id" ON "public"."budget_line" USING "btree" ("savings_goal_id");

CREATE UNIQUE INDEX "idx_budget_line_savings_withdrawal_group_kind" ON "public"."budget_line" USING "btree" ("savings_withdrawal_group_id", "kind") WHERE ("savings_withdrawal_group_id" IS NOT NULL);

CREATE INDEX "idx_budget_line_spread_group_id" ON "public"."budget_line" USING "btree" ("spread_group_id") WHERE ("spread_group_id" IS NOT NULL);

CREATE INDEX "idx_budget_line_tag_tag_id" ON "public"."budget_line_tag" USING "btree" ("tag_id");

CREATE INDEX "idx_budget_line_template_line_id" ON "public"."budget_line" USING "btree" ("template_line_id");

CREATE INDEX "idx_budget_templates_user_id" ON "public"."template" USING "btree" ("user_id");

CREATE INDEX "idx_budgets_created_at" ON "public"."monthly_budget" USING "btree" ("created_at");

CREATE INDEX "idx_budgets_month_year" ON "public"."monthly_budget" USING "btree" ("year", "month");

CREATE INDEX "idx_budgets_template_id" ON "public"."monthly_budget" USING "btree" ("template_id");

CREATE INDEX "idx_savings_goal_status" ON "public"."savings_goal" USING "btree" ("status");

CREATE INDEX "idx_savings_goal_user_id" ON "public"."savings_goal" USING "btree" ("user_id");

CREATE INDEX "idx_tag_user_id" ON "public"."tag" USING "btree" ("user_id");

CREATE UNIQUE INDEX "idx_tag_user_id_name_lower" ON "public"."tag" USING "btree" ("user_id", "lower"(NORMALIZE("name", NFC)));

CREATE INDEX "idx_template_line_account_id" ON "public"."template_line" USING "btree" ("account_id") WHERE ("account_id" IS NOT NULL);

CREATE INDEX "idx_template_line_asset_id" ON "public"."template_line" USING "btree" ("asset_id") WHERE ("asset_id" IS NOT NULL);

CREATE INDEX "idx_template_line_savings_goal_id" ON "public"."template_line" USING "btree" ("savings_goal_id");

CREATE INDEX "idx_template_line_tag_tag_id" ON "public"."template_line_tag" USING "btree" ("tag_id");

CREATE INDEX "idx_template_transactions_template_id" ON "public"."template_line" USING "btree" ("template_id");

CREATE INDEX "idx_transaction_account_id" ON "public"."transaction" USING "btree" ("account_id") WHERE ("account_id" IS NOT NULL);

CREATE INDEX "idx_transaction_budget_id" ON "public"."transaction" USING "btree" ("budget_id");

CREATE INDEX "idx_transaction_budget_line_id" ON "public"."transaction" USING "btree" ("budget_line_id") WHERE ("budget_line_id" IS NOT NULL);

CREATE INDEX "idx_transaction_date" ON "public"."transaction" USING "btree" ("transaction_date");

CREATE INDEX "idx_transaction_name_trgm" ON "public"."transaction" USING "gin" ("name" "extensions"."gin_trgm_ops");

CREATE INDEX "idx_transaction_tag_tag_id" ON "public"."transaction_tag" USING "btree" ("tag_id");

CREATE INDEX "mcp_activity_connection_created_idx" ON "public"."mcp_activity" USING "btree" ("connection_id", "created_at" DESC);

CREATE INDEX "mcp_activity_created_at_idx" ON "public"."mcp_activity" USING "btree" ("created_at");

CREATE INDEX "mcp_connection_client_id_idx" ON "public"."mcp_connection" USING "btree" ("client_id");

CREATE INDEX "mcp_connection_user_id_idx" ON "public"."mcp_connection" USING "btree" ("user_id");

CREATE INDEX "mcp_oauth_authorization_client_idx" ON "public"."mcp_oauth_authorization" USING "btree" ("client_id");

CREATE INDEX "mcp_oauth_authorization_connection_idx" ON "public"."mcp_oauth_authorization" USING "btree" ("connection_id");

CREATE INDEX "mcp_oauth_authorization_expiry_idx" ON "public"."mcp_oauth_authorization" USING "btree" ("expires_at");

CREATE INDEX "mcp_oauth_client_created_at_idx" ON "public"."mcp_oauth_client" USING "btree" ("created_at");

CREATE INDEX "mcp_oauth_token_connection_idx" ON "public"."mcp_oauth_token" USING "btree" ("connection_id");

CREATE INDEX "mcp_oauth_token_expiry_idx" ON "public"."mcp_oauth_token" USING "btree" ("refresh_expires_at");

CREATE INDEX "savings_goal_plan_withdrawal_user_id_idx" ON "public"."savings_goal_plan_withdrawal" USING "btree" ("user_id");

CREATE INDEX "transaction_import_fingerprint_budget_id_idx" ON "public"."transaction_import_fingerprint" USING "btree" ("budget_id");

CREATE UNIQUE INDEX "transaction_import_fingerprint_key" ON "public"."transaction" USING "btree" ("import_fingerprint") WHERE ("import_fingerprint" IS NOT NULL);

CREATE INDEX "transaction_source_savings_goal_idx" ON "public"."transaction" USING "btree" ("source_savings_goal_id", "transaction_date" DESC, "id") WHERE ("source_savings_goal_id" IS NOT NULL);

CREATE INDEX "user_default_account_asset_id_user_id_idx" ON "public"."user_default_account" USING "btree" ("asset_id", "user_id");

CREATE INDEX "user_feedback_user_created_at_idx" ON "public"."user_feedback" USING "btree" ("user_id", "created_at" DESC);

CREATE OR REPLACE TRIGGER "align_allocated_transaction_kind" AFTER UPDATE OF "kind" ON "public"."budget_line" FOR EACH ROW WHEN (("new"."kind" IS DISTINCT FROM "old"."kind")) EXECUTE FUNCTION "public"."align_allocated_transaction_kind"();

CREATE OR REPLACE TRIGGER "bump_own_savings_goal_balance_revision" BEFORE UPDATE OF "initial_amount", "start_date" ON "public"."savings_goal" FOR EACH ROW EXECUTE FUNCTION "public"."bump_own_savings_goal_balance_revision"();

CREATE OR REPLACE TRIGGER "bump_savings_goal_revision_from_budget_line" AFTER INSERT OR DELETE OR UPDATE ON "public"."budget_line" FOR EACH ROW EXECUTE FUNCTION "public"."bump_savings_goal_revision_from_budget_line"();

CREATE OR REPLACE TRIGGER "bump_savings_goal_revision_from_plan_withdrawal" AFTER INSERT OR DELETE OR UPDATE ON "public"."savings_goal_plan_withdrawal" FOR EACH ROW EXECUTE FUNCTION "public"."bump_savings_goal_revision_from_plan_withdrawal"();

CREATE OR REPLACE TRIGGER "bump_savings_goal_revision_from_transaction" AFTER INSERT OR DELETE OR UPDATE ON "public"."transaction" FOR EACH ROW EXECUTE FUNCTION "public"."bump_savings_goal_revision_from_transaction"();

CREATE OR REPLACE TRIGGER "carry_account_to_freed_transactions" BEFORE DELETE ON "public"."budget_line" FOR EACH ROW WHEN (("old"."account_id" IS NOT NULL)) EXECUTE FUNCTION "public"."carry_account_to_freed_transactions"();

CREATE OR REPLACE TRIGGER "clear_budget_line_plan_adjustment_marker" BEFORE UPDATE OF "source_savings_goal_id", "kind", "recurrence", "savings_goal_id" ON "public"."budget_line" FOR EACH ROW EXECUTE FUNCTION "public"."clear_budget_line_plan_adjustment_marker"();

CREATE OR REPLACE TRIGGER "clear_default_account_on_archive" AFTER UPDATE OF "archived_at" ON "public"."asset" FOR EACH ROW WHEN (("new"."archived_at" IS NOT NULL)) EXECUTE FUNCTION "public"."clear_default_account_on_archive"();

CREATE OR REPLACE TRIGGER "enforce_budget_line_account_link" BEFORE INSERT OR UPDATE OF "account_id", "budget_id" ON "public"."budget_line" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_account_link"();

CREATE OR REPLACE TRIGGER "enforce_budget_line_asset_link" BEFORE INSERT OR UPDATE OF "asset_id", "kind", "budget_id" ON "public"."budget_line" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_asset_line_link"();

CREATE OR REPLACE TRIGGER "enforce_budget_line_savings_goal_link" BEFORE INSERT OR UPDATE OF "savings_goal_id", "kind", "budget_id" ON "public"."budget_line" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_savings_goal_line_link"();

CREATE OR REPLACE TRIGGER "enforce_budget_line_savings_goal_source" BEFORE INSERT OR UPDATE OF "source_savings_goal_id", "budget_id" ON "public"."budget_line" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_budget_line_savings_goal_source"();

CREATE OR REPLACE TRIGGER "enforce_savings_goal_plan_withdrawal_owner" BEFORE INSERT OR UPDATE OF "savings_goal_id", "user_id" ON "public"."savings_goal_plan_withdrawal" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_savings_goal_plan_withdrawal_owner"();

CREATE OR REPLACE TRIGGER "enforce_template_line_account_link" BEFORE INSERT OR UPDATE OF "account_id", "template_id" ON "public"."template_line" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_account_link"();

CREATE OR REPLACE TRIGGER "enforce_template_line_asset_link" BEFORE INSERT OR UPDATE OF "asset_id", "kind", "template_id" ON "public"."template_line" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_asset_line_link"();

CREATE OR REPLACE TRIGGER "enforce_template_line_savings_goal_link" BEFORE INSERT OR UPDATE OF "savings_goal_id", "kind", "template_id" ON "public"."template_line" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_savings_goal_line_link"();

CREATE OR REPLACE TRIGGER "enforce_transaction_account_link" BEFORE INSERT OR UPDATE OF "account_id", "budget_id" ON "public"."transaction" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_account_link"();

CREATE OR REPLACE TRIGGER "enforce_transaction_budget_line_link" BEFORE INSERT OR UPDATE OF "budget_line_id", "budget_id" ON "public"."transaction" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_transaction_budget_line_link"();

CREATE OR REPLACE TRIGGER "enforce_transaction_savings_goal_source" BEFORE INSERT OR UPDATE OF "source_savings_goal_id", "budget_id", "budget_line_id" ON "public"."transaction" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_transaction_savings_goal_source"();

CREATE OR REPLACE TRIGGER "record_transaction_import_fingerprint" AFTER INSERT OR UPDATE OF "budget_id" ON "public"."transaction" FOR EACH ROW WHEN (("new"."import_fingerprint" IS NOT NULL)) EXECUTE FUNCTION "public"."record_transaction_import_fingerprint"();

CREATE OR REPLACE TRIGGER "snapshot_dismissed_asset_suggestion" AFTER UPDATE OF "suggestion_dismissed_at" ON "public"."asset" FOR EACH ROW WHEN ((("new"."suggestion_dismissed_at" IS NOT NULL) AND ("new"."suggestion_dismissed_at" IS DISTINCT FROM "old"."suggestion_dismissed_at"))) EXECUTE FUNCTION "public"."snapshot_dismissed_asset_suggestion"();

CREATE OR REPLACE TRIGGER "stamp_asset_suggestion_dismissal" BEFORE UPDATE OF "suggestion_dismissed_at" ON "public"."asset" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_asset_suggestion_dismissal"();

CREATE OR REPLACE TRIGGER "sync_savings_goal_withdrawal_name" AFTER UPDATE OF "name" ON "public"."savings_goal" FOR EACH ROW EXECUTE FUNCTION "public"."sync_savings_goal_withdrawal_name"();

CREATE OR REPLACE TRIGGER "template_limit_per_user" BEFORE INSERT ON "public"."template" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_template_limit_per_user"();

CREATE OR REPLACE TRIGGER "update_asset_category_updated_at" BEFORE UPDATE ON "public"."asset_category" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_asset_updated_at" BEFORE UPDATE ON "public"."asset" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_budget_line_updated_at" BEFORE UPDATE ON "public"."budget_line" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_budget_templates_updated_at" BEFORE UPDATE ON "public"."template" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_budgets_updated_at" BEFORE UPDATE ON "public"."monthly_budget" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_savings_goal_plan_withdrawal_updated_at" BEFORE UPDATE ON "public"."savings_goal_plan_withdrawal" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_savings_goal_updated_at" BEFORE UPDATE ON "public"."savings_goal" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_tag_updated_at" BEFORE UPDATE ON "public"."tag" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_template_transactions_updated_at" BEFORE UPDATE ON "public"."template_line" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_transaction_updated_at" BEFORE UPDATE ON "public"."transaction" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_user_default_account_updated_at" BEFORE UPDATE ON "public"."user_default_account" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_user_locale_preference_updated_at" BEFORE UPDATE ON "public"."user_locale_preference" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_user_reconciliation_updated_at" BEFORE UPDATE ON "public"."user_reconciliation" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

ALTER TABLE ONLY "public"."asset"
    ADD CONSTRAINT "asset_category_id_user_id_fkey" FOREIGN KEY ("category_id", "user_id") REFERENCES "public"."asset_category"("id", "user_id") ON DELETE RESTRICT;

ALTER TABLE ONLY "public"."asset_category"
    ADD CONSTRAINT "asset_category_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asset_snapshot"
    ADD CONSTRAINT "asset_snapshot_asset_id_user_id_fkey" FOREIGN KEY ("asset_id", "user_id") REFERENCES "public"."asset"("id", "user_id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asset_snapshot"
    ADD CONSTRAINT "asset_snapshot_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asset"
    ADD CONSTRAINT "asset_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."budget_line"
    ADD CONSTRAINT "budget_line_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."asset"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."budget_line"
    ADD CONSTRAINT "budget_line_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."asset"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."budget_line"
    ADD CONSTRAINT "budget_line_budget_id_fkey" FOREIGN KEY ("budget_id") REFERENCES "public"."monthly_budget"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."budget_line"
    ADD CONSTRAINT "budget_line_savings_goal_id_fkey" FOREIGN KEY ("savings_goal_id") REFERENCES "public"."savings_goal"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."budget_line"
    ADD CONSTRAINT "budget_line_source_savings_goal_id_fkey" FOREIGN KEY ("source_savings_goal_id") REFERENCES "public"."savings_goal"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."budget_line_tag"
    ADD CONSTRAINT "budget_line_tag_budget_line_id_fkey" FOREIGN KEY ("budget_line_id") REFERENCES "public"."budget_line"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."budget_line_tag"
    ADD CONSTRAINT "budget_line_tag_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "public"."tag"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."budget_line"
    ADD CONSTRAINT "budget_line_template_line_id_fkey" FOREIGN KEY ("template_line_id") REFERENCES "public"."template_line"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."template"
    ADD CONSTRAINT "budget_templates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."monthly_budget"
    ADD CONSTRAINT "budgets_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id");

ALTER TABLE ONLY "public"."monthly_budget"
    ADD CONSTRAINT "budgets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mcp_activity"
    ADD CONSTRAINT "mcp_activity_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."mcp_connection"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mcp_activity"
    ADD CONSTRAINT "mcp_activity_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mcp_connection"
    ADD CONSTRAINT "mcp_connection_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mcp_oauth_authorization"
    ADD CONSTRAINT "mcp_oauth_authorization_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."mcp_oauth_client"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mcp_oauth_authorization"
    ADD CONSTRAINT "mcp_oauth_authorization_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."mcp_connection"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mcp_oauth_token"
    ADD CONSTRAINT "mcp_oauth_token_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."mcp_connection"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."savings_goal_plan_withdrawal"
    ADD CONSTRAINT "savings_goal_plan_withdrawal_savings_goal_id_fkey" FOREIGN KEY ("savings_goal_id") REFERENCES "public"."savings_goal"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."savings_goal_plan_withdrawal"
    ADD CONSTRAINT "savings_goal_plan_withdrawal_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."savings_goal"
    ADD CONSTRAINT "savings_goal_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."tag"
    ADD CONSTRAINT "tag_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."template_line"
    ADD CONSTRAINT "template_line_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."asset"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."template_line"
    ADD CONSTRAINT "template_line_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."asset"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."template_line"
    ADD CONSTRAINT "template_line_savings_goal_id_fkey" FOREIGN KEY ("savings_goal_id") REFERENCES "public"."savings_goal"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."template_line_tag"
    ADD CONSTRAINT "template_line_tag_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "public"."tag"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."template_line_tag"
    ADD CONSTRAINT "template_line_tag_template_line_id_fkey" FOREIGN KEY ("template_line_id") REFERENCES "public"."template_line"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."template_line"
    ADD CONSTRAINT "template_transactions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."transaction"
    ADD CONSTRAINT "transaction_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."asset"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."transaction"
    ADD CONSTRAINT "transaction_budget_id_fkey" FOREIGN KEY ("budget_id") REFERENCES "public"."monthly_budget"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."transaction"
    ADD CONSTRAINT "transaction_budget_line_id_fkey" FOREIGN KEY ("budget_line_id") REFERENCES "public"."budget_line"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."transaction_import_fingerprint"
    ADD CONSTRAINT "transaction_import_fingerprint_budget_id_fkey" FOREIGN KEY ("budget_id") REFERENCES "public"."monthly_budget"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."transaction"
    ADD CONSTRAINT "transaction_source_savings_goal_id_fkey" FOREIGN KEY ("source_savings_goal_id") REFERENCES "public"."savings_goal"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."transaction_tag"
    ADD CONSTRAINT "transaction_tag_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "public"."tag"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."transaction_tag"
    ADD CONSTRAINT "transaction_tag_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "public"."transaction"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."user_default_account"
    ADD CONSTRAINT "user_default_account_asset_id_user_id_fkey" FOREIGN KEY ("asset_id", "user_id") REFERENCES "public"."asset"("id", "user_id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."user_default_account"
    ADD CONSTRAINT "user_default_account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."user_encryption_key"
    ADD CONSTRAINT "user_encryption_key_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."user_feedback"
    ADD CONSTRAINT "user_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."user_locale_preference"
    ADD CONSTRAINT "user_locale_preference_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."user_reconciliation"
    ADD CONSTRAINT "user_reconciliation_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

CREATE POLICY "Users can create own asset categories" ON "public"."asset_category" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can create own asset snapshots" ON "public"."asset_snapshot" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can create own assets" ON "public"."asset" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can create own budget lines" ON "public"."budget_line" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "budget_line"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can create own default account" ON "public"."user_default_account" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can create own locale preference" ON "public"."user_locale_preference" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can create own reconciliation" ON "public"."user_reconciliation" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can create own savings goal plan withdrawals" ON "public"."savings_goal_plan_withdrawal" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can create own savings goals" ON "public"."savings_goal" FOR INSERT WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));

CREATE POLICY "Users can create own tags" ON "public"."tag" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can create own templates" ON "public"."template" FOR INSERT WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));

CREATE POLICY "Users can create own transactions" ON "public"."transaction" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "transaction"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can delete own asset categories" ON "public"."asset_category" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can delete own asset snapshots" ON "public"."asset_snapshot" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can delete own assets" ON "public"."asset" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can delete own budget lines" ON "public"."budget_line" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "budget_line"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can delete own default account" ON "public"."user_default_account" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can delete own savings goal plan withdrawals" ON "public"."savings_goal_plan_withdrawal" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can delete own savings goals" ON "public"."savings_goal" FOR DELETE USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));

CREATE POLICY "Users can delete own tags" ON "public"."tag" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can delete own templates" ON "public"."template" FOR DELETE USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));

CREATE POLICY "Users can delete own transactions" ON "public"."transaction" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "transaction"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can delete template transactions for own templates" ON "public"."template_line" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."template" "bt"
  WHERE (("bt"."id" = "template_line"."template_id") AND ("bt"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can insert template transactions for own templates" ON "public"."template_line" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."template" "bt"
  WHERE (("bt"."id" = "template_line"."template_id") AND ("bt"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can link own tags to own budget lines" ON "public"."budget_line_tag" FOR INSERT TO "authenticated" WITH CHECK (((EXISTS ( SELECT 1
   FROM ("public"."budget_line" "bl"
     JOIN "public"."monthly_budget" "mb" ON (("mb"."id" = "bl"."budget_id")))
  WHERE (("bl"."id" = "budget_line_tag"."budget_line_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) AND (EXISTS ( SELECT 1
   FROM "public"."tag"
  WHERE (("tag"."id" = "budget_line_tag"."tag_id") AND ("tag"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));

CREATE POLICY "Users can link own tags to own template lines" ON "public"."template_line_tag" FOR INSERT TO "authenticated" WITH CHECK (((EXISTS ( SELECT 1
   FROM ("public"."template_line" "tl"
     JOIN "public"."template" "t" ON (("t"."id" = "tl"."template_id")))
  WHERE (("tl"."id" = "template_line_tag"."template_line_id") AND ("t"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) AND (EXISTS ( SELECT 1
   FROM "public"."tag"
  WHERE (("tag"."id" = "template_line_tag"."tag_id") AND ("tag"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));

CREATE POLICY "Users can link own tags to own transactions" ON "public"."transaction_tag" FOR INSERT TO "authenticated" WITH CHECK (((EXISTS ( SELECT 1
   FROM ("public"."transaction" "t"
     JOIN "public"."monthly_budget" "mb" ON (("mb"."id" = "t"."budget_id")))
  WHERE (("t"."id" = "transaction_tag"."transaction_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) AND (EXISTS ( SELECT 1
   FROM "public"."tag"
  WHERE (("tag"."id" = "transaction_tag"."tag_id") AND ("tag"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));

CREATE POLICY "Users can see whether they submitted feedback" ON "public"."user_feedback" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can submit own feedback" ON "public"."user_feedback" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can unlink own budget line tags" ON "public"."budget_line_tag" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."budget_line" "bl"
     JOIN "public"."monthly_budget" "mb" ON (("mb"."id" = "bl"."budget_id")))
  WHERE (("bl"."id" = "budget_line_tag"."budget_line_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can unlink own template line tags" ON "public"."template_line_tag" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."template_line" "tl"
     JOIN "public"."template" "t" ON (("t"."id" = "tl"."template_id")))
  WHERE (("tl"."id" = "template_line_tag"."template_line_id") AND ("t"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can unlink own transaction tags" ON "public"."transaction_tag" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."transaction" "t"
     JOIN "public"."monthly_budget" "mb" ON (("mb"."id" = "t"."budget_id")))
  WHERE (("t"."id" = "transaction_tag"."transaction_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can update own asset categories" ON "public"."asset_category" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can update own assets" ON "public"."asset" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can update own budget lines" ON "public"."budget_line" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "budget_line"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can update own default account" ON "public"."user_default_account" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can update own locale preference" ON "public"."user_locale_preference" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can update own reconciliation" ON "public"."user_reconciliation" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can update own savings goal plan withdrawals" ON "public"."savings_goal_plan_withdrawal" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can update own savings goals" ON "public"."savings_goal" FOR UPDATE USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));

CREATE POLICY "Users can update own tags" ON "public"."tag" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can update own templates" ON "public"."template" FOR UPDATE USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));

CREATE POLICY "Users can update own transactions" ON "public"."transaction" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "transaction"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can update template transactions for own templates" ON "public"."template_line" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."template" "bt"
  WHERE (("bt"."id" = "template_line"."template_id") AND ("bt"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."template" "bt"
  WHERE (("bt"."id" = "template_line"."template_id") AND ("bt"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can view own asset categories" ON "public"."asset_category" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can view own asset snapshots" ON "public"."asset_snapshot" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can view own assets" ON "public"."asset" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can view own budget line tags" ON "public"."budget_line_tag" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."budget_line" "bl"
     JOIN "public"."monthly_budget" "mb" ON (("mb"."id" = "bl"."budget_id")))
  WHERE (("bl"."id" = "budget_line_tag"."budget_line_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can view own budget lines" ON "public"."budget_line" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "budget_line"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can view own default account" ON "public"."user_default_account" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can view own import fingerprints" ON "public"."transaction_import_fingerprint" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "transaction_import_fingerprint"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can view own locale preference" ON "public"."user_locale_preference" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can view own reconciliation" ON "public"."user_reconciliation" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can view own savings goal plan withdrawals" ON "public"."savings_goal_plan_withdrawal" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can view own savings goals" ON "public"."savings_goal" FOR SELECT USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));

CREATE POLICY "Users can view own tags" ON "public"."tag" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Users can view own template line tags" ON "public"."template_line_tag" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."template_line" "tl"
     JOIN "public"."template" "t" ON (("t"."id" = "tl"."template_id")))
  WHERE (("tl"."id" = "template_line_tag"."template_line_id") AND ("t"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can view own templates" ON "public"."template" FOR SELECT USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));

CREATE POLICY "Users can view own transaction tags" ON "public"."transaction_tag" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."transaction" "t"
     JOIN "public"."monthly_budget" "mb" ON (("mb"."id" = "t"."budget_id")))
  WHERE (("t"."id" = "transaction_tag"."transaction_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can view own transactions" ON "public"."transaction" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget" "mb"
  WHERE (("mb"."id" = "transaction"."budget_id") AND ("mb"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));

CREATE POLICY "Users can view template transactions based on template access" ON "public"."template_line" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."template" "bt"
  WHERE (("bt"."id" = "template_line"."template_id") AND (("bt"."user_id" IS NULL) OR ("bt"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));

CREATE POLICY "Utilisateurs peuvent créer leurs budgets" ON "public"."monthly_budget" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Utilisateurs peuvent modifier leurs budgets" ON "public"."monthly_budget" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Utilisateurs peuvent supprimer leurs budgets" ON "public"."monthly_budget" FOR DELETE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

CREATE POLICY "Utilisateurs peuvent voir leurs budgets" ON "public"."monthly_budget" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));

ALTER TABLE "public"."asset" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asset_category" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asset_snapshot" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."budget_line" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."budget_line_tag" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "insert_policy" ON "public"."user_encryption_key" FOR INSERT WITH CHECK ((( SELECT "auth"."role"() AS "role") = 'service_role'::"text"));

ALTER TABLE "public"."mcp_activity" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."mcp_connection" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."mcp_oauth_authorization" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."mcp_oauth_client" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."mcp_oauth_token" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."monthly_budget" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."savings_goal" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."savings_goal_plan_withdrawal" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_policy" ON "public"."user_encryption_key" FOR SELECT USING ((( SELECT "auth"."role"() AS "role") = 'service_role'::"text"));

CREATE POLICY "service_role_all" ON "public"."mcp_activity" USING ((( SELECT "auth"."role"() AS "role") = 'service_role'::"text")) WITH CHECK ((( SELECT "auth"."role"() AS "role") = 'service_role'::"text"));

CREATE POLICY "service_role_all" ON "public"."mcp_connection" USING ((( SELECT "auth"."role"() AS "role") = 'service_role'::"text")) WITH CHECK ((( SELECT "auth"."role"() AS "role") = 'service_role'::"text"));

ALTER TABLE "public"."tag" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."template" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."template_line" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."template_line_tag" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."transaction" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."transaction_import_fingerprint" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."transaction_tag" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "update_policy" ON "public"."user_encryption_key" FOR UPDATE USING ((( SELECT "auth"."role"() AS "role") = 'service_role'::"text")) WITH CHECK ((( SELECT "auth"."role"() AS "role") = 'service_role'::"text"));

ALTER TABLE "public"."user_default_account" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."user_encryption_key" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."user_feedback" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."user_locale_preference" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."user_reconciliation" ENABLE ROW LEVEL SECURITY;

ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";

GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";

REVOKE ALL ON FUNCTION "public"."align_allocated_transaction_kind"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."align_allocated_transaction_kind"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_savings_goal_deletion"("p_goal_id" "uuid", "p_mode" "text", "p_revision" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_savings_goal_deletion"("p_goal_id" "uuid", "p_mode" "text", "p_revision" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_savings_goal_deletion"("p_goal_id" "uuid", "p_mode" "text", "p_revision" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_savings_goal_generation_stop"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_min_period_index" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_savings_goal_generation_stop"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_min_period_index" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_savings_goal_generation_stop"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_min_period_index" integer) TO "service_role";

GRANT ALL ON TABLE "public"."budget_line" TO "anon";
GRANT ALL ON TABLE "public"."budget_line" TO "authenticated";
GRANT ALL ON TABLE "public"."budget_line" TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_savings_goal_plan"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_savings_goal_plan"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_savings_goal_plan_core"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."apply_savings_goal_plan_with_destinations"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb", "p_expected_revision" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_savings_goal_plan_with_destinations"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb", "p_expected_revision" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_savings_goal_plan_with_destinations"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb", "p_expected_revision" bigint) TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_savings_goal_plan_with_destinations_core"("p_goal_id" "uuid", "p_min_period_index" integer, "p_line_updates" "jsonb", "p_plan_withdrawals" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."apply_template_line_operations"("template_id" "uuid", "budget_ids" "uuid"[], "delete_ids" "uuid"[], "updated_lines" "jsonb", "created_lines" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_template_line_operations"("template_id" "uuid", "budget_ids" "uuid"[], "delete_ids" "uuid"[], "updated_lines" "jsonb", "created_lines" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_template_line_operations"("template_id" "uuid", "budget_ids" "uuid"[], "delete_ids" "uuid"[], "updated_lines" "jsonb", "created_lines" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."apply_template_line_operations_with_tags"("p_template_id" "uuid", "p_budget_ids" "uuid"[], "p_delete_ids" "uuid"[], "p_updated_lines" "jsonb", "p_created_lines" "jsonb", "p_line_tag_pairs" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_template_line_operations_with_tags"("p_template_id" "uuid", "p_budget_ids" "uuid"[], "p_delete_ids" "uuid"[], "p_updated_lines" "jsonb", "p_created_lines" "jsonb", "p_line_tag_pairs" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_template_line_operations_with_tags"("p_template_id" "uuid", "p_budget_ids" "uuid"[], "p_delete_ids" "uuid"[], "p_updated_lines" "jsonb", "p_created_lines" "jsonb", "p_line_tag_pairs" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."assert_savings_goal_withdrawal_tags"("p_tag_ids" "uuid"[]) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."bulk_replace_template_line_tags_and_sync"("p_line_tag_pairs" "jsonb", "p_budget_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bulk_replace_template_line_tags_and_sync"("p_line_tag_pairs" "jsonb", "p_budget_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."bulk_replace_template_line_tags_and_sync"("p_line_tag_pairs" "jsonb", "p_budget_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."bump_own_savings_goal_balance_revision"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bump_own_savings_goal_balance_revision"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."bump_savings_goal_balance_revision"("p_goal_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bump_savings_goal_balance_revision"("p_goal_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."bump_savings_goal_revision_from_budget_line"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bump_savings_goal_revision_from_budget_line"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."bump_savings_goal_revision_from_plan_withdrawal"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bump_savings_goal_revision_from_plan_withdrawal"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."bump_savings_goal_revision_from_transaction"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bump_savings_goal_revision_from_transaction"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."carry_account_to_freed_transactions"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."carry_account_to_freed_transactions"() TO "service_role";

GRANT ALL ON TABLE "public"."transaction" TO "anon";
GRANT ALL ON TABLE "public"."transaction" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction" TO "service_role";

REVOKE ALL ON FUNCTION "public"."check_unchecked_transactions"("p_budget_line_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_unchecked_transactions"("p_budget_line_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_unchecked_transactions"("p_budget_line_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."clear_budget_line_plan_adjustment_marker"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."clear_default_account_on_archive"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."clear_default_account_on_archive"() TO "service_role";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."asset" TO "authenticated";
GRANT ALL ON TABLE "public"."asset" TO "service_role";

GRANT UPDATE("category_id") ON TABLE "public"."asset" TO "authenticated";

GRANT UPDATE("name") ON TABLE "public"."asset" TO "authenticated";

GRANT UPDATE("in_pulpe") ON TABLE "public"."asset" TO "authenticated";

GRANT UPDATE("archived_at") ON TABLE "public"."asset" TO "authenticated";

GRANT UPDATE("suggestion_dismissed_at") ON TABLE "public"."asset" TO "authenticated";

REVOKE ALL ON FUNCTION "public"."create_asset_with_first_snapshot"("p_category_id" "uuid", "p_name" "text", "p_currency" "text", "p_direction" "text", "p_in_pulpe" boolean, "p_value" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_asset_with_first_snapshot"("p_category_id" "uuid", "p_name" "text", "p_currency" "text", "p_direction" "text", "p_in_pulpe" boolean, "p_value" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."create_asset_with_first_snapshot"("p_category_id" "uuid", "p_name" "text", "p_currency" "text", "p_direction" "text", "p_in_pulpe" boolean, "p_value" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."create_budget_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_month" integer, "p_year" integer, "p_description" "text", "p_excluded_savings_goal_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."create_budget_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_month" integer, "p_year" integer, "p_description" "text", "p_excluded_savings_goal_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_budget_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_month" integer, "p_year" integer, "p_description" "text", "p_excluded_savings_goal_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_budget_lines_spread"("p_spread_group_id" "uuid", "p_lines" "jsonb", "p_source_budget_line_id" "uuid", "p_source_transaction_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_budget_lines_spread"("p_spread_group_id" "uuid", "p_lines" "jsonb", "p_source_budget_line_id" "uuid", "p_source_transaction_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_budget_lines_spread"("p_spread_group_id" "uuid", "p_lines" "jsonb", "p_source_budget_line_id" "uuid", "p_source_transaction_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_periods" "jsonb", "p_excluded_savings_goal_ids_by_period" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_periods" "jsonb", "p_excluded_savings_goal_ids_by_period" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."create_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_periods" "jsonb", "p_excluded_savings_goal_ids_by_period" "jsonb") TO "authenticated";

REVOKE ALL ON FUNCTION "public"."create_savings_goal_withdrawal"("p_goal_id" "uuid", "p_expected_revision" bigint, "p_transaction" "jsonb", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_savings_goal_withdrawal"("p_goal_id" "uuid", "p_expected_revision" bigint, "p_transaction" "jsonb", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_savings_goal_withdrawal"("p_goal_id" "uuid", "p_expected_revision" bigint, "p_transaction" "jsonb", "p_tag_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_template_with_lines"("p_user_id" "uuid", "p_name" "text", "p_description" "text", "p_is_default" boolean, "p_lines" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_template_with_lines"("p_user_id" "uuid", "p_name" "text", "p_description" "text", "p_is_default" boolean, "p_lines" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_template_with_lines"("p_user_id" "uuid", "p_name" "text", "p_description" "text", "p_is_default" boolean, "p_lines" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint) TO "service_role";

REVOKE ALL ON FUNCTION "public"."enforce_account_link"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_account_link"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enforce_asset_line_link"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_asset_line_link"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enforce_budget_line_savings_goal_source"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_budget_line_savings_goal_source"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enforce_savings_goal_line_link"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_savings_goal_line_link"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enforce_savings_goal_plan_withdrawal_owner"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_savings_goal_plan_withdrawal_owner"() TO "service_role";

GRANT ALL ON FUNCTION "public"."enforce_template_limit_per_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_template_limit_per_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_template_limit_per_user"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enforce_transaction_budget_line_link"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_transaction_budget_line_link"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."enforce_transaction_savings_goal_source"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_transaction_savings_goal_source"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."generate_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_start_month" integer, "p_start_year" integer, "p_count" integer, "p_excluded_savings_goal_ids_by_period" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."generate_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_start_month" integer, "p_start_year" integer, "p_count" integer, "p_excluded_savings_goal_ids_by_period" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."generate_budgets_from_template"("p_user_id" "uuid", "p_template_id" "uuid", "p_start_month" integer, "p_start_year" integer, "p_count" integer, "p_excluded_savings_goal_ids_by_period" "jsonb") TO "authenticated";

REVOKE ALL ON FUNCTION "public"."get_savings_goal_deletion_impact"("p_goal_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_savings_goal_deletion_impact"("p_goal_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_savings_goal_deletion_impact"("p_goal_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."list_asset_movements"("p_since" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_asset_movements"("p_since" timestamp with time zone) TO "service_role";
GRANT ALL ON FUNCTION "public"."list_asset_movements"("p_since" timestamp with time zone) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."list_asset_movements_for"("p_since" timestamp with time zone, "p_asset_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_asset_movements_for"("p_since" timestamp with time zone, "p_asset_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."list_asset_movements_for"("p_since" timestamp with time zone, "p_asset_id" "uuid") TO "authenticated";

REVOKE ALL ON FUNCTION "public"."lock_savings_goal_for_withdrawal"("p_goal_id" "uuid", "p_expected_revision" bigint) FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."mcp_oauth_claim_refresh"("p_hash" "text", "p_client_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mcp_oauth_claim_refresh"("p_hash" "text", "p_client_id" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."mcp_oauth_complete_authorization"("p_id" "uuid", "p_user_id" "uuid", "p_client_name" "text", "p_mode" "text", "p_wrapped_key" "text", "p_upstream" "text", "p_code_hash" "text", "p_generation" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mcp_oauth_complete_authorization"("p_id" "uuid", "p_user_id" "uuid", "p_client_name" "text", "p_mode" "text", "p_wrapped_key" "text", "p_upstream" "text", "p_code_hash" "text", "p_generation" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."mcp_oauth_exchange_code"("p_code_hash" "text", "p_client_id" "text", "p_redirect_uri" "text", "p_resource" "text", "p_access_hash" "text", "p_refresh_hash" "text", "p_access_expires_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mcp_oauth_exchange_code"("p_code_hash" "text", "p_client_id" "text", "p_redirect_uri" "text", "p_resource" "text", "p_access_hash" "text", "p_refresh_hash" "text", "p_access_expires_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."mcp_oauth_finish_refresh"("p_token_id" "uuid", "p_upstream" "text", "p_access_hash" "text", "p_refresh_hash" "text", "p_access_expires_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mcp_oauth_finish_refresh"("p_token_id" "uuid", "p_upstream" "text", "p_access_hash" "text", "p_refresh_hash" "text", "p_access_expires_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."mcp_oauth_purge_orphan_clients"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mcp_oauth_purge_orphan_clients"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."reconcile_savings_goal_target_date"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_expected_target_date" "date", "p_patch" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reconcile_savings_goal_target_date"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_expected_target_date" "date", "p_patch" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reconcile_savings_goal_target_date"("p_goal_id" "uuid", "p_mode" "text", "p_budget_line_ids" "uuid"[], "p_expected_target_date" "date", "p_patch" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_transaction_import_fingerprint"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_transaction_import_fingerprint"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."rekey_user_encrypted_data"("p_user_id" "uuid", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rekey_user_encrypted_data"("p_user_id" "uuid", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."rekey_user_encrypted_data_core"("p_user_id" "uuid", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."rekey_user_encrypted_data_with_asset_snapshots"("p_user_id" "uuid", "p_asset_snapshots" "jsonb", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rekey_user_encrypted_data_with_asset_snapshots"("p_user_id" "uuid", "p_asset_snapshots" "jsonb", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."rekey_user_encrypted_data_with_plan_withdrawals"("p_user_id" "uuid", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rekey_user_encrypted_data_with_plan_withdrawals"("p_user_id" "uuid", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."rekey_user_encrypted_data_with_starting_amount"("p_user_id" "uuid", "p_starting_amount" "text", "p_asset_snapshots" "jsonb", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rekey_user_encrypted_data_with_starting_amount"("p_user_id" "uuid", "p_starting_amount" "text", "p_asset_snapshots" "jsonb", "p_plan_withdrawals" "jsonb", "p_budget_lines" "jsonb", "p_transactions" "jsonb", "p_template_lines" "jsonb", "p_savings_goals" "jsonb", "p_monthly_budgets" "jsonb", "p_key_check" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."replace_budget_line_tags"("p_budget_line_id" "uuid", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replace_budget_line_tags"("p_budget_line_id" "uuid", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."replace_budget_line_tags"("p_budget_line_id" "uuid", "p_tag_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."replace_template_line_tags"("p_template_line_id" "uuid", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replace_template_line_tags"("p_template_line_id" "uuid", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."replace_template_line_tags"("p_template_line_id" "uuid", "p_tag_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."replace_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replace_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."replace_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."snapshot_dismissed_asset_suggestion"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."snapshot_dismissed_asset_suggestion"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."stamp_asset_suggestion_dismissal"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."stamp_asset_suggestion_dismissal"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."sync_savings_goal_withdrawal_name"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_savings_goal_withdrawal_name"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."toggle_budget_line_check"("p_budget_line_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."toggle_budget_line_check"("p_budget_line_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."toggle_budget_line_check"("p_budget_line_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."toggle_transaction_check"("p_transaction_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."toggle_transaction_check"("p_transaction_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."toggle_transaction_check"("p_transaction_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_budget_line_with_tags"("p_budget_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_budget_line_with_tags"("p_budget_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_budget_line_with_tags"("p_budget_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint, "p_patch" "jsonb", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint, "p_patch" "jsonb", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_savings_goal_withdrawal"("p_transaction_id" "uuid", "p_expected_revision" bigint, "p_patch" "jsonb", "p_tag_ids" "uuid"[]) TO "service_role";

GRANT ALL ON TABLE "public"."template_line" TO "anon";
GRANT ALL ON TABLE "public"."template_line" TO "authenticated";
GRANT ALL ON TABLE "public"."template_line" TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_template_line_with_tags"("p_template_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_template_line_with_tags"("p_template_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_template_line_with_tags"("p_template_line_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_transaction_with_tags"("p_transaction_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_transaction_with_tags"("p_transaction_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_transaction_with_tags"("p_transaction_id" "uuid", "p_patch" "jsonb", "p_tag_ids" "uuid"[]) TO "service_role";

GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";

GRANT ALL ON TABLE "public"."asset_category" TO "authenticated";
GRANT ALL ON TABLE "public"."asset_category" TO "service_role";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."asset_snapshot" TO "authenticated";
GRANT ALL ON TABLE "public"."asset_snapshot" TO "service_role";

GRANT ALL ON TABLE "public"."asset_latest_snapshot" TO "anon";
GRANT ALL ON TABLE "public"."asset_latest_snapshot" TO "authenticated";
GRANT ALL ON TABLE "public"."asset_latest_snapshot" TO "service_role";

GRANT ALL ON TABLE "public"."budget_line_tag" TO "anon";
GRANT ALL ON TABLE "public"."budget_line_tag" TO "authenticated";
GRANT ALL ON TABLE "public"."budget_line_tag" TO "service_role";

GRANT ALL ON TABLE "public"."mcp_activity" TO "service_role";

GRANT ALL ON TABLE "public"."mcp_connection" TO "service_role";

GRANT ALL ON TABLE "public"."mcp_oauth_authorization" TO "service_role";

GRANT ALL ON TABLE "public"."mcp_oauth_client" TO "service_role";

GRANT ALL ON TABLE "public"."mcp_oauth_token" TO "service_role";

GRANT ALL ON TABLE "public"."monthly_budget" TO "anon";
GRANT ALL ON TABLE "public"."monthly_budget" TO "authenticated";
GRANT ALL ON TABLE "public"."monthly_budget" TO "service_role";

GRANT ALL ON TABLE "public"."savings_goal" TO "anon";
GRANT ALL ON TABLE "public"."savings_goal" TO "authenticated";
GRANT ALL ON TABLE "public"."savings_goal" TO "service_role";

GRANT ALL ON TABLE "public"."savings_goal_plan_withdrawal" TO "anon";
GRANT ALL ON TABLE "public"."savings_goal_plan_withdrawal" TO "authenticated";
GRANT ALL ON TABLE "public"."savings_goal_plan_withdrawal" TO "service_role";

GRANT ALL ON TABLE "public"."tag" TO "anon";
GRANT ALL ON TABLE "public"."tag" TO "authenticated";
GRANT ALL ON TABLE "public"."tag" TO "service_role";

GRANT ALL ON TABLE "public"."template" TO "anon";
GRANT ALL ON TABLE "public"."template" TO "authenticated";
GRANT ALL ON TABLE "public"."template" TO "service_role";

GRANT ALL ON TABLE "public"."template_line_tag" TO "anon";
GRANT ALL ON TABLE "public"."template_line_tag" TO "authenticated";
GRANT ALL ON TABLE "public"."template_line_tag" TO "service_role";

GRANT ALL ON TABLE "public"."transaction_import_fingerprint" TO "service_role";
GRANT SELECT ON TABLE "public"."transaction_import_fingerprint" TO "authenticated";

GRANT ALL ON TABLE "public"."transaction_tag" TO "anon";
GRANT ALL ON TABLE "public"."transaction_tag" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_tag" TO "service_role";

GRANT ALL ON TABLE "public"."user_default_account" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."user_default_account" TO "authenticated";

GRANT ALL ON TABLE "public"."user_encryption_key" TO "service_role";

GRANT ALL ON TABLE "public"."user_feedback" TO "service_role";
GRANT INSERT ON TABLE "public"."user_feedback" TO "authenticated";

GRANT SELECT("user_id") ON TABLE "public"."user_feedback" TO "authenticated";

GRANT ALL ON TABLE "public"."user_locale_preference" TO "service_role";
GRANT SELECT,INSERT,UPDATE ON TABLE "public"."user_locale_preference" TO "authenticated";

GRANT ALL ON TABLE "public"."user_reconciliation" TO "service_role";
GRANT SELECT,INSERT,UPDATE ON TABLE "public"."user_reconciliation" TO "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" REVOKE ALL ON FUNCTIONS FROM PUBLIC;

RESET ALL;
