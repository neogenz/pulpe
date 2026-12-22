-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- A client that could write linear_issue_id would point the account-deletion
-- cleanup at someone else's Linear ticket and send it to the trash. Clients
-- may only insert the columns the backend fills; created_at keeps its default.

REVOKE INSERT ON public.user_suggestion FROM authenticated;
GRANT INSERT (id, user_id, category, message, platform, app_version, screen)
  ON public.user_suggestion TO authenticated;
