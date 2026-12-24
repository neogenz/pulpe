# Configuration frontend

Les variables `PUBLIC_*` deviennent `frontend/projects/webapp/public/config.json` au build, et l'app charge ce fichier au démarrage.

- `frontend/scripts/generate-config.ts` lit `process.env` et le fichier désigné par `DOTENV_CONFIG_PATH` (`.env` par défaut), valide avec `EnvSchema`, puis écrit `config.json`. Une variable absente ou invalide arrête le build et affiche son nom.
- `ApplicationConfiguration` charge `/config.json` avant tout le reste et l'expose en signals. Sans ce fichier, l'app ne démarre pas.
- Le fichier est servi au navigateur : rien de secret dans une variable `PUBLIC_*`.

`pnpm start` et `pnpm test:e2e` régénèrent `config.json`. À la main :

```bash
cd frontend
pnpm generate:config                                 # depuis .env
DOTENV_CONFIG_PATH=.env.e2e pnpm generate:config     # depuis .env.e2e
```

## Variables

Toutes sont requises. `frontend/.env.example` les commente une par une.

| Variable | Valeur |
| --- | --- |
| `PUBLIC_ENVIRONMENT` | `development`, `production`, `preview`, `local` ou `test` |
| `PUBLIC_SUPABASE_URL` | URL Supabase, `localhost` ou IP du réseau local |
| `PUBLIC_SUPABASE_ANON_KEY` | clé `sb_publishable_*` ou ancien JWT |
| `PUBLIC_BACKEND_API_URL` | URL dont le chemin commence par `/api` |
| `PUBLIC_POSTHOG_API_KEY` | `phc_` suivi d'au moins 36 caractères |
| `PUBLIC_POSTHOG_HOST` | URL PostHog, ou proxy relatif comme `/ph` |
| `PUBLIC_POSTHOG_ENABLED` | `true` ou `false` |
| `PUBLIC_POSTHOG_CAPTURE_PAGEVIEWS` | `true` ou `false` |
| `PUBLIC_POSTHOG_CAPTURE_PAGELEAVES` | `true` ou `false` |
| `PUBLIC_POSTHOG_SESSION_RECORDING_ENABLED` | `true` ou `false` |
| `PUBLIC_POSTHOG_MASK_INPUTS` | `true` ou `false` |
| `PUBLIC_POSTHOG_SAMPLE_RATE` | nombre de `0` à `1` |
| `PUBLIC_POSTHOG_DEBUG` | `true` ou `false` |
| `PUBLIC_TURNSTILE_SITE_KEY` | clé de test Cloudflare (`0x` à `3x`) ou clé de production |

## Valeurs par environnement

| Environnement | Source |
| --- | --- |
| Développement | `frontend/.env`, non versionné |
| Tests E2E et CI | `frontend/.env.e2e`, versionné, valeurs factices, PostHog désactivé |
| Preview et production | Vercel |
