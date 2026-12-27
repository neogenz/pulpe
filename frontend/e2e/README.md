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

## Quoi tester ici

Un test de navigateur prouve ce qu'un test de composant ne peut pas voir : un parcours sur
plusieurs écrans, le corps d'une requête, le stockage après un rechargement, la mise en page
mobile, le clavier. Un message d'erreur, un champ invalide ou un calcul se teste dans le spec
du composant ou dans `shared/`.

## Fixture

`fixtures/test-fixtures.ts` fournit `authenticatedPage` (session et API simulées) et les page
objects de `pages/`. L'utilisateur se choisit avec l'option `auth` :
`test.use({ auth: { provider: 'google' } })`.

Un test qui change d'utilisateur en cours de route appelle `setupAuthBypass(page, options)`
lui-même. `seedStorage` écrit une valeur dans le stockage au format de l'application.

L'API répond avec la table `DEFAULT_API` de `mocks/api-responses.ts`. Une route enregistrée
dans un test (`mockJson(page, url, json)`) prend le dessus.

## CI

La CI lance les projets `Critical User Journeys (Mocked)` (`tests/critical-path/`, chaque
test simule sa session) et `Feature Tests (Mocked)` (`tests/features/`).
