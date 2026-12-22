-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- Messages sent from « Une idée ? Un souci ? » are write-only for authenticated
-- clients. The backend counts the daily limit and records the Linear ticket
-- number with the service role. Messages whose ticket creation failed:
--   select id, created_at from public.user_suggestion where linear_issue_id is null order by created_at;

CREATE TABLE public.user_suggestion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text CHECK (category IN ('idea', 'problem', 'question')),
  -- Unicode code points, matching Swift `unicodeScalars` and JavaScript string iteration.
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 2000),
  platform text NOT NULL CHECK (platform IN ('web', 'ios', 'android')),
  app_version text NOT NULL CHECK (char_length(app_version) BETWEEN 1 AND 32),
  screen text NOT NULL CHECK (char_length(screen) BETWEEN 1 AND 200),
  linear_issue_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX user_suggestion_user_created_at_idx
  ON public.user_suggestion (user_id, created_at DESC);

ALTER TABLE public.user_suggestion ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_suggestion FROM anon, authenticated;
GRANT INSERT ON public.user_suggestion TO authenticated;

CREATE POLICY "Users can submit own suggestion"
  ON public.user_suggestion
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);
