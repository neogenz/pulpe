# Tests E2E (Playwright)

L'authentification et l'API sont simulées : la suite ne demande ni backend ni compte.

## Commandes (depuis `frontend/`)

```bash
pnpm test:e2e                                               # toute la suite
pnpm test:e2e --project="Feature Tests (Mocked)"            # les fonctionnalités seules
pnpm test:e2e --grep "scénario"                             # un sous-ensemble
pnpm test:e2e:ui                                            # mode interactif
```

Playwright démarre lui-même l'application avec `.env.e2e` et refuse un serveur déjà ouvert
sur le port 4200.

## Fixture

`fixtures/test-fixtures.ts` fournit `authenticatedPage` (session et API simulées) et les page
objects de `pages/`. Une route enregistrée dans un test prend le dessus sur la route de la
fixture.

## CI

La CI lance les projets `Critical User Journeys (Mocked)` (`tests/critical-path/`, session
préparée par `auth.setup.ts`) et `Feature Tests (Mocked)` (`tests/features/`).
