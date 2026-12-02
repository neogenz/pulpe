-- pulpe:migration-phase expand
-- Ne pas compter l'argent séparé dans une comparaison (PUL-391 CA11): once, at
-- rollout, every template line and every unchecked prévision without account
-- takes its owner's default account. The comparison no longer writes typed
-- balances, so a rent without account would leave the account too high every
-- month.
--
-- A row whose « Versée sur » or « Tiré de » is the default account keeps no
-- account, as a new movement would (the `*_account_not_asset` CHECK refuses
-- it). Checked prévisions and movements are left as they are: a movement
-- attached to a prévision follows its account. Replaying it changes nothing.

UPDATE public.template_line tl
SET account_id = d.asset_id
FROM public.template t
JOIN public.user_default_account d ON d.user_id = t.user_id
WHERE tl.template_id = t.id
  AND tl.account_id IS NULL
  AND tl.asset_id IS DISTINCT FROM d.asset_id;

UPDATE public.budget_line bl
SET account_id = d.asset_id
FROM public.monthly_budget mb
JOIN public.user_default_account d ON d.user_id = mb.user_id
WHERE bl.budget_id = mb.id
  AND bl.account_id IS NULL
  AND bl.checked_at IS NULL
  AND bl.asset_id IS DISTINCT FROM d.asset_id;
