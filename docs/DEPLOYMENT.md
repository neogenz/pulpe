# Deployment Guide - Pulpe

## TLDR - Quick Deploy

```text
# 1. Quality check
pnpm quality && pnpm test && pnpm test:e2e

# 2. Run the agent release workflow from a clean, synchronized main
/release
```

`/release` prepares one `release/vX.Y.Z` branch and one version commit, merged into
`main` through its single preparation PR. Approval of the exact version and notes is
the only human release gate. Canonical CI then drives the native auto-merge, staging
proof, migrations, `production` pointer advance, provider proofs, tag/Release and,
when declared, strict App Store validation and review submission.

## Architecture

| Domain                        | Content        | Vercel Project   | Framework               |
| ----------------------------- | -------------- | ---------------- | ----------------------- |
| `pulpe.app` / `www.pulpe.app` | Landing page   | `pulpe-landing`  | Next.js                 |
| `app.pulpe.app`               | Angular webapp | `pulpe-frontend` | Angular                 |
| `api.pulpe.app`               | Backend NestJS | Railway          | -                       |

## Branches

`main` is permanent staging, `production` is the pointer that the release publish job
advances. The branch model is in [../CONTRIBUTING.md](../CONTRIBUTING.md).

## Initial Setup

### Database (Supabase)

#### Create project

1. Go to https://supabase.com/dashboard
2. **New Project** > `pulpe-production` > Region: `eu-central-2` (the region of the current production project)
3. Get credentials from **Settings > API**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

#### Run migrations

```bash
cd backend-nest
supabase link --project-ref [PROJECT_REF]
supabase db push --remote
supabase unlink
```

This remote bootstrap is only for the newly created project above. The persistent
staging branch follows Git `main`; subsequent production migrations are applied only
by the protected release workflow described below.

- `🏭 Production Release` detects changes in `backend-nest/supabase/migrations/`
  between the last published release and the candidate. That published anchor must be
  a strict ancestor of the candidate; the authorized `production` pointer must equal
  the published anchor; partial production advancement stops for inspection. No
  pull-request job receives production secrets.
- Published migration files are immutable. The one exception is the
  [squash of what v0.67.0 shipped](#squashed-history). Every new file starts, before any
  SQL, with `-- pulpe:migration-phase expand` or `-- pulpe:migration-phase contract`. Contract
  files also require `-- pulpe:safe-after vX.Y.Z`; that release tag must already be an
  ancestor of the release baseline.
- Expand migrations reject destructive/security-weakening SQL, `DO`, dynamic
  `EXECUTE`, unsafe required columns and unclassified procedural bodies. Added
  `CHECK` and `FOREIGN KEY` table constraints require `NOT VALID`; `UNIQUE`,
  `PRIMARY KEY`, `EXCLUDE` and unknown immediate constraints belong in a later
  contract migration. A new `CREATE VIEW` is additive, but `CREATE OR REPLACE VIEW`
  is rejected because it can change existing client behavior. Prefer additive tables,
  columns with a default, indexes, policies and explicit `CREATE OR REPLACE FUNCTION`
  definitions.
- On PostgreSQL 17, `NOT VALID` skips the initial table scan for `CHECK` and
  `FOREIGN KEY`, while still enforcing the constraint on new writes. It reduces
  rollout scan and lock pressure; it does not prove compatibility with older clients.
- The checker is deliberately conservative and heuristic, not a PostgreSQL parser or
  a substitute for SQL review. Split ambiguous changes or classify them as contract.
- CI checks the PR range and includes the result in `ci-success`. Production replays
  the exact published-anchor/candidate range before the protected Supabase dry-run
  and apply, after rechecking that `main` still points to the candidate. The pointer
  advances only when the apply succeeded. The run then prints the remote migration
  list; nothing compares it with the local files.
- Both commands use `--include-all` to include unapplied migrations from feature
  branches whose timestamps precede the remote tip. Applied versions are skipped;
  no seed, custom-role replay or history repair is enabled. Review ordering and
  compatibility for the complete pending set, not just its newest timestamp.
- Create locally with `supabase migration new [description]`. Never run `db push`
  against the linked production project outside the protected workflow.

#### Squashed history

`20261126120000_list_asset_movements_for.sql`, the last migration v0.67.0 shipped, holds
the whole schema of that release. The 125 files before it keep their name, because the CLI
and Supabase branching compare versions with the history of the database, never contents.
Each one holds only `SELECT 1;` and the command that shows its original. The contract check
accepts exactly these contents and refuses any other change to a published file.

| The database holds                                         | Pushing the current files                                                                                                              |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Nothing                                                    | Runs the baseline, then the later files.                                                                                               |
| Every version up to `20261126120000` (production, staging) | Runs only the later files it lacks.                                                                                                    |
| Only versions older than `20261126120000`                  | Records the missing stubs as applied, then stops on the baseline with `type "priority_level" already exists`. The schema is unchanged. |
| `20261126120000`, but not one of the older versions        | Records that stub as applied: its change never reaches the database, and no error says so.                                             |

Recreate a database of the last two kinds: `bun run supabase:reset` locally, a branch reset
in the Supabase dashboard for a preview. To keep its rows, push the files of v0.67.0 to it
before the current ones. This works only if the current files were never pushed to it: even a
failed push records the stubs as applied, and the changes they replaced can no longer run.

Staging applies the files as soon as they reach `main`, and records the stub of a version it
lacks: after that, nothing shows the gap. So before merging into `main` the pull request that
brings the squash, check with `supabase migration list --remote=<project ref>` that staging
holds every version up to `20261126120000`. Production does: the v0.67.0 release run listed
all 126.

#### Maintenance window

Railway `MAINTENANCE_MODE=true` freezes the API during a maintenance window: all
non-exempt routes return `503 MAINTENANCE`, while `/health`, `/`,
`/api/v1/maintenance/status`, and `/api/v1/app/version` stay available for control
and rollback. Set it, wait for the deployment, then verify both the public status
and a protected route:

```bash
curl https://api.pulpe.app/api/v1/maintenance/status
# {"maintenanceMode":true,...}
curl -i https://api.pulpe.app/api/v1/budgets
# HTTP 503 with code MAINTENANCE
```

Set `MAINTENANCE_MODE=false`, wait for Railway, then verify `maintenanceMode: false`
and `/health`. Deletion claims live in server-owned `app_metadata`; the runtime has
no fallback to client-writable `user_metadata`.

#### Export data (optional)

```bash
cd backend-nest
supabase link --project-ref [PROJECT_REF]
supabase db dump -f supabase/[timestamp]_data.sql --data-only --use-copy --remote
supabase unlink
```

### Backend (Railway)

Configure a Railway service with these environment variables:

```env
NODE_ENV=production
RAILWAY_DOCKERFILE_PATH=backend-nest/Dockerfile
PORT=3000
SUPABASE_URL=https://[PROJECT_REF].supabase.co
SUPABASE_ANON_KEY=[ANON_KEY]
SUPABASE_SERVICE_ROLE_KEY=[SERVICE_ROLE_KEY]
TURNSTILE_SECRET_KEY=[TURNSTILE_SECRET_KEY]
ENCRYPTION_MASTER_KEY=[64_HEX_CHARACTERS]
MCP_WRAPPING_KEY=[64_HEX_CHARACTERS]  # preview and production, or whenever MCP is configured
CORS_ORIGIN=https://app.pulpe.app
```

The three `SUPABASE_*` variables, `TURNSTILE_SECRET_KEY`, `ENCRYPTION_MASTER_KEY` and `MCP_WRAPPING_KEY` are mandatory: the application **will not start** without them.

Then set these values on the service itself, in `preview` and in `production`. No file in the repository sets them:

| Setting         | Value                                                                                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Builder         | Dockerfile                                                                                                                                                      |
| Dockerfile path | `backend-nest/Dockerfile`                                                                                                                                       |
| Root directory  | empty (the repository root)                                                                                                                                     |
| Replicas        | `1`, never more: the PIN attempt limit is counted in the server's memory, so a second instance would allow more attempts (see [ENCRYPTION.md](./ENCRYPTION.md)) |

> **Rebuilding an existing environment: reuse its `ENCRYPTION_MASTER_KEY` and `MCP_WRAPPING_KEY`.** With a new master key, the amounts already stored can no longer be read; with a new wrapping key, the assistants already connected lose access. Only a new environment generates its own, one per variable: `openssl rand -hex 32`.

MCP stays disabled until `MCP_UPSTREAM_CLIENT_ID` and `MCP_UPSTREAM_CLIENT_SECRET` are set (see `backend-nest/.env.example`). In the same change, set `MCP_RESOURCE_URL` and `MCP_CONSENT_URL` to the public HTTPS addresses of that environment (backend `/mcp`, web app `/mcp-consent`): they default to localhost, and the server refuses to start with MCP enabled on those defaults.

Initial bootstrap only: `railway link`, `railway up --detach`, then
`railway domain`. Normal production releases always use the event-driven flow
below; operators never run `railway up` for a release.

### Frontend — Angular App (Vercel project: `pulpe-frontend`)

**Domain:** `app.pulpe.app`

Configure Production environment variables in Vercel:

| Variable                   | Value                               | Description            |
| -------------------------- | ----------------------------------- | ---------------------- |
| `PUBLIC_SUPABASE_URL`      | `https://[PROJECT_REF].supabase.co` | Supabase project URL   |
| `PUBLIC_SUPABASE_ANON_KEY` | `[ANON_KEY]`                        | Supabase anonymous key |
| `PUBLIC_BACKEND_API_URL`   | `https://[RAILWAY_URL]/api/v1`      | Railway backend URL    |
| `PUBLIC_ENVIRONMENT`       | `production`                        | Current environment    |

The Vercel build runs `frontend/scripts/generate-config.ts` (via `pnpm generate:config`), which reads `PUBLIC_*` variables, validates with Zod, and generates `config.json`.

PostHog variables (Production):

```env
PUBLIC_POSTHOG_HOST=/ph                          # Reverse proxy (see vercel.json)
POSTHOG_PERSONAL_API_KEY=phx_...                 # Sourcemaps upload (CI)
POSTHOG_CLI_ENV_ID=12345                         # Sourcemaps upload (CI)
POSTHOG_HOST=https://eu.i.posthog.com            # Sourcemaps upload (CI, direct access)
```

> **Note**: `PUBLIC_POSTHOG_HOST=/ph` routes analytics traffic via the Vercel reverse proxy (`/ph/*` > `eu.i.posthog.com`), bypassing ad-blockers.

**Ignored Build Step**: `ignoreCommand` in [`vercel.json`](../vercel.json). It skips the build when `frontend/`, `shared/` and the root build files are unchanged since the project's last successful deployment of the same branch (`$VERCEL_GIT_PREVIOUS_SHA`). The staging proof replays this command, so it must keep comparing with that deployment.

### Frontend — Landing Page (Vercel project: `pulpe-landing`)

**Domain:** `pulpe.app`, `www.pulpe.app`

1. **Add New Project**: connect the same GitHub repo
2. **Root Directory**: `landing`
3. **Framework Preset**: Next.js
4. **Output Directory**: leave default (Next.js manages it)

The build and install commands come from [`landing/vercel.json`](../landing/vercel.json).

Environment variables:

| Variable                        | Value                      | Description                                                                   |
| ------------------------------- | -------------------------- | ----------------------------------------------------------------------------- |
| `NEXT_PUBLIC_ANGULAR_APP_URL`   | `https://app.pulpe.app`    | Webapp URL for CTA links                                                      |
| `PUBLIC_POSTHOG_API_KEY`        | `phc_...`                  | PostHog project key (Pulpe Webapp, ID 87621)                                  |
| `PUBLIC_POSTHOG_HOST`           | `/ph`                      | Reverse proxy (see landing/vercel.json)                                       |
| `PUBLIC_POSTHOG_ENABLED`        | `true`                     | Enable analytics                                                              |
| `POSTHOG_PERSONAL_API_KEY`      | `phx_...`                  | Release creation on deploy (see [MONITORING.md](./MONITORING.md)) |
| `POSTHOG_CLI_ENV_ID`            | `87621`                    | PostHog project ID (same as webapp)                                           |

**Ignored Build Step**: `ignoreCommand` in [`landing/vercel.json`](../landing/vercel.json), same rule as the Angular app for `landing/` and the root build files.

### PostHog proxy and identities

Both Vercel projects proxy `/ph/*` to PostHog EU, to get past ad blockers
([`vercel.json`](../vercel.json), [`landing/vercel.json`](../landing/vercel.json)).

Les deux apps utilisent `cross_subdomain_cookie: false` et des
`persistence_name` distincts. La landing et l'app authentifiée ne partagent donc
ni `distinct_id`, ni appareil, ni session. Les anciens cookies partagés sont
expirés avant l'initialisation du SDK. Les CTA conservent uniquement leurs
paramètres UTM dans l'URL.

### Preview branches (Vercel)

For a preview branch, only add variables that differ from production. Example:

- **Name**: `PUBLIC_BACKEND_API_URL`
- **Value**: `https://backend-preview-xyz.railway.app/api/v1`
- **Environment**: Preview

Other variables inherit from production values.

### Local development

Create a `.env` in `frontend/` to override values without modifying code:

```env
PUBLIC_SUPABASE_URL=http://localhost:54321
PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0
PUBLIC_BACKEND_API_URL=http://localhost:3000/api/v1
PUBLIC_ENVIRONMENT=local
```

The file is git-ignored. Then:

```bash
cd frontend
pnpm generate:config
```

### Custom domain (pulpe.app)

#### Registrar

Domain purchased at **Infomaniak**.

#### DNS Configuration (Infomaniak)

| Type  | Name | Value                                    |
| ----- | ---- | ---------------------------------------- |
| A     | @    | `76.76.21.21`                            |
| CNAME | www  | `cname.vercel-dns.com`                   |
| CNAME | app  | `cname.vercel-dns.com`                   |
| CNAME | api  | `backend-production-e7df.up.railway.app` |

#### Vercel — Angular App (`pulpe-frontend`)

1. **Settings > Domains** > `app.pulpe.app`
2. **Variable Production**:
   ```
   PUBLIC_BACKEND_API_URL=https://api.pulpe.app/api/v1
   ```

#### Vercel — Landing (`pulpe-landing`)

1. **Settings > Domains** > `pulpe.app` and `www.pulpe.app`

#### Railway (Backend API)

1. **Settings > Networking > Custom Domain** > `api.pulpe.app` (port 8080)
2. **Variable**:
   ```
   CORS_ORIGIN=https://app.pulpe.app
   ```

#### Supabase (Auth)

**Dashboard > Authentication > URL Configuration**:

- **Site URL**: `https://app.pulpe.app`
- **Redirect URLs**:
  - `https://app.pulpe.app/**`
  - `https://app.pulpe.app/reset-password`
  - `https://www.pulpe.app/**`

Les previews Vercel ne doivent pas utiliser `https://*.vercel.app/**`. Si un
callback de preview est nécessaire, ajouter manuellement uniquement le motif
borné au slug réel de l’équipe propriétaire, puis le consigner ici.

**Vérifications manuelles après déploiement du reset iOS**:

- [ ] Les projets Supabase preview et production autorisent exactement `https://app.pulpe.app/reset-password`
- [ ] `https://app.pulpe.app/.well-known/apple-app-site-association` répond en `application/json`
- [ ] Le fichier AASA contient uniquement `AJ37X7C82G.app.pulpe.ios` et `/reset-password`
- [ ] Le lien ouvre l’app signée sur appareil réel
- [ ] Sans l’app, `/reset-password` ouvre le parcours Angular
- [ ] Une app qui déclare seulement `pulpe://` ne reçoit pas le callback de récupération

#### Google OAuth (Cloud Console)

**APIs & Services > Credentials > OAuth 2.0 Client IDs**:

- **Authorized JavaScript origins**: `https://app.pulpe.app`, `https://pulpe.app`
- **Redirect URI**: `https://[PROJECT_ID].supabase.co/auth/v1/callback` (unchanged)

#### Cloudflare Turnstile

**Dashboard > Turnstile > Widget**:

- Domains: `pulpe.app`, `app.pulpe.app`

#### PostHog

**Settings > Toolbar Authorized URLs**:

- `https://pulpe.app`
- `https://app.pulpe.app`

### GitHub Actions Secrets

> Production and signing credentials belong to their restricted GitHub Environments. Never expose them to PR jobs.

| Secret                          | Value                    | Used by                                                    |
| ------------------------------- | ------------------------ | ---------------------------------------------------------- |
| `SUPABASE_ACCESS_TOKEN`         | Supabase CLI token       | Production Release migrations                              |
| `PRODUCTION_DB_PASSWORD`        | Supabase DB password     | Production Release migrations                              |
| `PRODUCTION_PROJECT_ID`         | Supabase project ref     | Production Release migrations                              |
| `POSTHOG_PERSONAL_API_KEY`      | PostHog personal API key | iOS releases                                               |
| `POSTHOG_WEBAPP_PROJECT_ID`     | `87621`                  | iOS releases                                               |
| `PULPE_RELEASE_APP_ID`          | GitHub App ID            | Advances `production`, tags releases, opens the Expo patch PR |
| `PULPE_RELEASE_APP_PRIVATE_KEY` | GitHub App private key   | Creates short-lived release tokens                         |
| `RAILWAY_PRODUCTION_TOKEN`      | Railway project token    | Verifies the active production SHA                         |
| `VERCEL_AUTOMATION_BYPASS_SECRET_FRONTEND` | Bypass secret of the Vercel project `pulpe-frontend` | Staging proof: reads the app behind Vercel's login |
| `VERCEL_AUTOMATION_BYPASS_SECRET_LANDING` | Bypass secret of the Vercel project `pulpe-landing` | Staging proof: reads the site behind Vercel's login |

The two bypass secrets belong to the `production` environment. Create each one in its Vercel project, under **Settings > Deployment Protection > Protection Bypass for Automation**. Without a valid one, the staging proof fails and a release stops there.

See [MONITORING.md](./MONITORING.md) for what each release publishes to PostHog.

### Repository settings the release relies on

Read back every changed repository, environment or ruleset setting before starting a release.

- The repository's native **Allow auto-merge** setting is enabled.
- `main` is PR-only with required `✅ CI Success` and no bypass. GitHub does not require an up-to-date branch: `✅ CI Success` fails only when `main` moved during its run, and the release run checks the base again.
- The `production` environment has no required reviewer: the release approval replaces it. Keep its secrets and branch restrictions (production secrets are limited to a branch); the automatic caller runs on protected `main`.
- `ios-distribution` is restricted to protected `main` for automatic release and internal TestFlight; no reviewer gate. Preserve temporary signing credentials and cleanup.
- The production GitHub App needs Contents write, to fast-forward `production`, create tags and releases and push the Expo patch branch, and Pull requests write, for `expo-drift.yml` to open that PR and enable its auto-merge. The release PR's auto-merge uses the approving releaser's GitHub identity.

## Release Process

The canonical proposal and preparation procedure is [.claude/skills/release/SKILL.md](../.claude/skills/release/SKILL.md).
The owner's approval of the exact version, notes and optional iOS identity authorizes one preparation PR. GitHub does not attest chat approval: the approving releaser creates the one-commit `release/vX.Y.Z` PR and enables native auto-merge for its exact head.

1. Native GitHub auto-merge waits for protected PR CI and creates a merge commit. The approved notes live in `.release/manifest.json`, mirrored in the PR body below the version/head-SHA marker. Do not edit or rebase the approved head.
2. The `main` push runs `staging-proof.yml`: canonical PR CI, exact tested tree, three provider deployments and smoke checks. A Vercel project skipped by its Ignored Build Step counts through its last `main` build of the same project tree. Feature PRs stop here.
3. Only a release branch continues through `needs` to reusable `production.yml`: verify the one-commit approval, merge parents, exact manifest, unchanged `main` and published production anchor; migration contract → dry-run → apply; then fast-forward and read back `production`.
4. The same run calls reusable `production-finalize.yml`. It waits for exact Vercel/Railway deployments, checks public health/version, creates the annotated tag and GitHub Release from committed notes and reads both back. No deployment webhook, cross-run production artifacts or release lock are needed.
5. An iOS contract for this product version calls `ios-distribute.yml` after publication. It verifies the exact production SHA/tag, archives/uploads once, reads back a valid exact build, copies published metadata (no partial metadata directory/deletes), writes approved notes, validates strictly and submits once with `AFTER_APPROVAL`. Apple review is external. Internal TestFlight remains a separate manual dispatch and never submits for review.

The non-cancelling `release-main` concurrency group spans the complete DAG; iOS also shares `ios-distribution` with internal uploads. GitHub concurrency is not a merge freeze or FIFO queue. Avoid merging another PR during a release; if `main` moves, the exact-SHA checks stop rather than silently promoting a newer candidate. Pending runs may be replaced by GitHub; an interrupted release requires inspection, not automatic recovery.

On failure, stop and inspect the run plus remote production/tag/release/ASC state. No force push, provider deploy, compensating rollback or automatic retry. A partially advanced production pointer must be reconciled explicitly. Automatic iOS is first-attempt-only and requires a fresh build and a version this chain has not touched: an existing build, a version past `PREPARE_FOR_SUBMISSION`, ambiguous upload or partial submission stops without uploading/submitting again. A version created by hand to carry its screenshots, still in `PREPARE_FOR_SUBMISSION`, is accepted. Even a successful Apple mutation can be followed by an eventual-consistency error; inspect the exact remote version before any separately authorized recovery. Never allocate a new identity to hide uncertainty.

## Post-Deployment Monitoring

### Automatic Health Checks

- **Frontend (Vercel)**: built-in monitoring
- **Landing (Vercel)**: built-in monitoring
- **Backend (Railway)**: endpoint `/health`
- **Database (Supabase)**: dashboard monitoring

### Manual Checks

```bash
curl https://pulpe.app                           # Landing accessible
curl https://app.pulpe.app                       # Angular app accessible
curl https://api.pulpe.app/health                # Backend API
# PostHog sourcemaps > Vercel build logs: "PostHog source maps processing completed!"
```

**Production issue?** > [TROUBLESHOOTING.md](./TROUBLESHOOTING.md)
