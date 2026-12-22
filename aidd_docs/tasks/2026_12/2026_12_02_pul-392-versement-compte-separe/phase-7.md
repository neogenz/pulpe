---
status: pending
---

# Instruction: Branche : vérifications d'ensemble, ticket rejoué, apps installées

## Architecture projection

```txt
.
└── aidd_docs/tasks/2026_12/2026_12_02_pul-392-versement-compte-separe/
    ├── plan.md ✏️
    └── planner-notes.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 à 6 en place ; `bun run supabase:reset` avec l'accord de la session parente (base locale partagée par tous les worktrees) ; `android/.env` copié de `android/.env.example` avec `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth` décommenté ; jeu d'essai du ticket créé sur la base locale, le 12 novembre simulé par le mois en cours | disponible 6 000, Compte courant 5 000, Livret 10 000, Chantier Dupont 20 000, Compte commun 4 000, Crédit auto 12 000 | system |
| Happy path | `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine | verts | cli |
| Happy path | Specs d'intégration de `backend-nest`, boucle `psql` des suites SQL, `check-migration-contract.cjs`, cible iOS entière, `ng build` | verts ; chaque script imprime `ASSERTIONS PASSED` ; nombre de tests iOS non nul | cli |
| Happy path | Ticket rejoué sur le web et le simulateur iOS, et sur l'émulateur Android s'il démarre | CA1 à CA14 avec les chiffres du ticket | browser |
| Edge case  | App iOS et Android du tag `v0.67.0` contre l'API locale de la branche : ouvrir la Dépense « Versée sur » Compte commun de CA4, changer son montant ; sur iOS seulement, créer une Épargne « Versée sur » Livret sur le « Compte » Chantier Dupont | libellé « Dette remboursée » et aide de dette sur iOS, lien gardé par une modification sans changement de nature ; création refusée (400) avec l'avis d'échec de l'app ; totaux du budget justes | system |
| Teardown   | `git worktree remove` du worktree `v0.67.0` ; `bun run supabase:reset` avec l'accord de la session parente | base et worktrees remis | system |

## Tasks to do

### `1)` Vérifications de la branche

> Toute la branche passe les contrôles du dépôt.

1. `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine.
2. `cd backend-nest && SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun run test:integration` ; boucle `psql` de `backend-nest/supabase/tests/README.md` ; `node .github/scripts/check-migration-contract.cjs origin/main HEAD` ; `bun run lint:arch`.
3. iOS : `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO`, cible `PulpeTests` entière, nombre exécuté lu.
4. `cd frontend && pnpm exec ng build`.

### `2)` Le ticket dans les apps

> Chaque critère est vu dans l'app réelle, avec les chiffres du ticket.

1. Web et iOS (flag `net_worth` allumé) : CA1 à CA12 et CA14 rejoués à la main, chacun noté piloté à la main, couvert par un test, ou non vérifié.
2. CA8 part de la « Charpente » 25 000 pointée sur Chantier Dupont (story 1, CA15) ; CA5 et CA14 créent le mois suivant depuis le modèle ; CA14 remet Compte commun dans le budget par « Compter dans mon budget du mois » (story 2).
3. Android : CA13 et les listes de CA1 à CA3 sur l'émulateur, avec `android/.env` du Setup (flag `net_worth` forcé) ; s'il ne démarre pas, noter « non piloté » avec les specs Jest de la phase 6 comme preuve.
4. iOS : flag `net_worth` posé avant le lancement par `xcrun simctl spawn 'Pulpe Tests' defaults write app.pulpe.ios pulpe.feature_flags.net_worth -bool YES` ; s'il repasse à faux après `refresh()`, le noter et demander à Maxime comment l'allumer pour l'utilisateur local.

### `3)` Les apps installées

> Une app d'avant l'epic lit et modifie une Dépense versée sur un compte sans fausser les totaux, et reçoit le refus attendu pour un choix que la liste refuse.

1. `git worktree add` au tag `v0.67.0`, puis `pnpm install --frozen-lockfile` et `pnpm build:shared` dans ce worktree (le hook d'installation ne tourne qu'au début d'une session).
   - iOS : `cd ios && xcodegen generate` (le `.xcodeproj` est ignoré par git, `ios/.gitignore:3`), schéma `PulpeLocal` et `Local.xcconfig` du tag, simulateur `Pulpe Tests` ; flag forcé avant le lancement par `xcrun simctl spawn 'Pulpe Tests' defaults write app.pulpe.ios pulpe.feature_flags.net_worth -bool YES` (le `FeatureFlagsStore` du tag lit ce cache, puis `refresh()` le remplace par la réponse de PostHog : s'il repasse à faux, le relevé iOS est « non piloté », le code du tag sert de preuve, et allumer le flag dans PostHog attend l'accord de Maxime).
   - Android : `.env` copié de `android/.env.example` du tag avec `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth` décommenté (`:32`), `adb reverse tcp:3000 tcp:3000` et `adb reverse tcp:54321 tcp:54321`, client Expo du tag.
2. Ouvrir la Dépense de CA4 et changer son montant : noter le libellé et l'aide affichés, puis lire dans l'API locale que `asset_id` est gardé.
3. iOS seulement (Android `v0.67.0` n'a pas de champ d'en face) : créer une Épargne « Versée sur » Livret avec le « Compte » Chantier Dupont ; noter ce que l'app affiche, et lire le 400 `this counterpart cannot be chosen` dans les logs de l'API.
4. Retirer le worktree. Si une app du tag ne se construit pas, la noter « non pilotée » : les specs de cas d'usage de la phase 3 restent la preuve.

### `4)` Clôture du plan

> Le plan dit ce qui est livré.

1. Reporter dans `planner-notes.md` (« Installed apps ») ce que les apps `v0.67.0` ont affiché.
2. `status: implemented` dans `plan.md` une fois les tâches 1 à 3 vertes.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chaque commande listée est verte sur le HEAD final, et le nombre de tests iOS exécutés est lu et non nul. |
| 2    | CA1 à CA14 sont vus avec les chiffres du ticket sur le web et iOS, CA13 sur Android ou noté « non piloté » avec sa preuve ; chacun est noté piloté à la main, couvert par un test, ou non vérifié. |
| 3    | Avec les apps `v0.67.0`, la Dépense versée sur Compte commun garde son lien après une modification de montant, l'Épargne iOS sur un « Compte » séparé est refusée en 400, et ce que chaque app affiche est noté ; sinon l'app est notée « non pilotée » avec la spec ou le code du tag comme preuve. |
| 4    | `planner-notes.md` porte le relevé des apps installées et `plan.md` porte `status: implemented`. |
