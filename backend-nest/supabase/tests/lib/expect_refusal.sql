-- Runs one statement as the current role and checks the exact refusal message.
-- Include it after BEGIN: the ROLLBACK of the suite takes it away.
CREATE FUNCTION public.test_expect_refusal(p_sql text, p_message text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_message text;
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    v_message := SQLERRM;
  END;
  IF v_message IS NULL THEN
    RAISE EXCEPTION 'FAIL: expected "%" but the statement succeeded: %', p_message, p_sql;
  END IF;
  IF v_message <> p_message THEN
    RAISE EXCEPTION 'FAIL: expected "%" but got "%": %', p_message, v_message, p_sql;
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.test_expect_refusal(text, text) TO authenticated;
