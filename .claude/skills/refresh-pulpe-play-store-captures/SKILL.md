---
name: refresh-pulpe-play-store-captures
description: Regenerates the Pulpe Play Store phone screenshots from the real Android app on the local seed, checks them, and leaves them ready to commit. Use when Android screens changed before a release, or when asked to refresh the Play captures.
---

# Refresh Pulpe Play Store Captures

How the chain works, its languages and its upload: `android/docs-android/RELEASE.md#store-screenshots`. This skill adds what an agent must check around it.

## 1. Check the local data

The captures show `demo@pulpe.test` as the local database holds it, so a stale schema or a test row reaches the store.

```bash
ls backend-nest/supabase/migrations/*.sql | wc -l
psql "postgresql://postgres:postgres@localhost:54322/postgres" -At -c "select count(*) from supabase_migrations.schema_migrations;"
psql "postgresql://postgres:postgres@localhost:54322/postgres" -At -c "select to_char(created_at, 'YYYY-MM') from monthly_budget where id = '22222222-0008-4026-a008-888888888888';"
psql "postgresql://postgres:postgres@localhost:54322/postgres" -At -c "select t.name, t.created_at from transaction t join monthly_budget b on b.id = t.budget_id join auth.users u on u.id = b.user_id where u.email = 'demo@pulpe.test' and t.created_at > (select min(t2.created_at) + interval '1 hour' from transaction t2 join monthly_budget b2 on b2.id = t2.budget_id where b2.user_id = u.id);"
```

Both counts must match, the third query must return this month (the last reset, up to which the seed ticks the savings goals) and the last one nothing. Otherwise stop and ask Maxime to run `bun run supabase:reset` in `backend-nest` **from this checkout** (a checkout behind `origin/main` resets to an older schema). Never start, stop or reset Supabase yourself, and never edit the demo account.

## 2. Generate

Start this checkout's backend on port 3000 if `curl -sf http://localhost:3000/health` fails, then run the script in the background (about 15 minutes):

```bash
pnpm --filter pulpe-android store:screenshots
test "$(cat android/fastlane/metadata/android/screenshots-version)" = "$(jq -r .expo.version android/app.json)"
```

The script boots and stops its own emulator. A failed Maestro step leaves the committed images untouched: read its debug screenshot before running it again.

## 3. Inspect every image

Open each image of `android/fastlane/metadata/android/*/images/phoneScreenshots/` at a readable size. Reject and rerun on:

- a loading state, a dialog ("isn't responding"), a toast or a text cut off;
- a wrong language;
- figures that differ from the App Store visuals: a negative year-end balance on the second visual means test rows on the demo account (back to step 1).

## 4. Hand over

Stop the backend you started. Commit only `android/fastlane/metadata/android/`, with the release when `/release` called this skill.
