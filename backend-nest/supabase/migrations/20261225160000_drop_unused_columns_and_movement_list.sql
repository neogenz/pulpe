-- pulpe:migration-phase contract
-- pulpe:safe-after v0.67.0
-- What nothing reads or writes any more, v0.67.0 included.

-- Dismissing a suggested value: the route kept for installed apps writes nothing.
DROP TRIGGER stamp_asset_suggestion_dismissal ON public.asset;
DROP TRIGGER snapshot_dismissed_asset_suggestion ON public.asset;
DROP FUNCTION public.stamp_asset_suggestion_dismissal();
DROP FUNCTION public.snapshot_dismissed_asset_suggestion();
ALTER TABLE public.asset DROP COLUMN suggestion_dismissed_at;

-- The priority of a goal left the product; the values users had chosen go too.
ALTER TABLE public.savings_goal DROP COLUMN priority;
DROP TYPE public.priority_level;

-- Superseded by list_asset_movements_for, which also names each movement.
DROP FUNCTION public.list_asset_movements(timestamptz);
