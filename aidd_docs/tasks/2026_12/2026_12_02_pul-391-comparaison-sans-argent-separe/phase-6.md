---
status: pending
---

# Instruction: Branche : vérifications d'ensemble, ticket rejoué, apps installées

## Architecture projection

```txt
.
└── aidd_docs/tasks/2026_12/2026_12_02_pul-391-comparaison-sans-argent-separe/plan.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 à 5 en place ; `bun run supabase:reset` ; jeu d'essai du ticket sur la base locale | solde pointé de novembre 5’000, Compte pro 5’000, Chantier 20’000, Compte commun 3’000 | system |
| Happy path | `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine | verts | cli |
| Happy path | Specs d'intégration de `backend-nest`, boucle `psql` des suites SQL, `check-migration-contract.cjs` | vertes ; chaque script imprime `ASSERTIONS PASSED` | cli |
| Happy path | Ticket rejoué sur le web, le simulateur iOS et l'émulateur Android | CA1 à CA11 tels que le ticket les chiffre | browser |
| Edge case  | App du tag `v0.67.0` contre l'API locale de la branche : comparaison avec Chantier séparé pris comme ligne de solde, écart noté, terminer | le suivi de Chantier est refusé (400) ; l'app montre son propre avis d'échec ; aucune photo de cette comparaison ; écart sans compte ; Chantier non suivi (limite acceptée jusqu'à la mise à jour forcée) | system |
| Edge case  | Utilisateur sans compte séparé : comparaison complète sur le web | même écran qu'avant la story à l'étape 2 ; aucune photo ; écart sur le compte par défaut | browser |
| Teardown   | `git worktree remove` du worktree `v0.67.0` ; `bun run supabase:reset` | base et worktrees remis | system |

## Tasks to do

### `1)` Vérifications de la branche

> Toute la branche passe les contrôles du dépôt.

1. `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine (`CONTRIBUTING.md` § Quality gate).
2. `cd backend-nest && SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun run test:integration` (`aidd_docs/memory/testing.md`) ; boucle `psql` de `backend-nest/supabase/tests/README.md` ; `node .github/scripts/check-migration-contract.cjs origin/main HEAD`.
3. iOS : `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' CODE_SIGNING_ALLOWED=NO`, cible `PulpeTests` entière, nombre exécuté lu.
4. `cd frontend && pnpm exec ng build`.

### `2)` Le ticket dans les trois apps

> Chaque critère est vu dans l'app réelle.

1. Rejouer CA1 à CA10 sur le web, iOS et Android contre l'API locale, chacun noté piloté à la main ou couvert par un test.
2. CA11 : la migration ne se rejoue pas dans une app (elle tourne une fois, au `supabase:reset`) ; noter CA11 « couvert par `default_account_backfill.sql` et la spec d'intégration de la phase 2 (loyer pointé, Compte pro 3’500) », puis vérifier dans une app que le loyer posé sur Compte pro et pointé donne bien 3’500.

### `3)` Les apps installées

> Une app d'avant l'epic qui prend un compte séparé comme ligne de solde reçoit le refus attendu, sans fausser le suivi ni la valeur de ce compte.

1. `git worktree add` au tag `v0.67.0`.
   - iOS : schéma `PulpeLocal` et `Local.xcconfig` du tag, simulateur `Pulpe Tests`.
   - Android : `.env` copié de `android/.env.example` du tag, `adb reverse tcp:3000 tcp:3000` et `adb reverse tcp:54321 tcp:54321`, client Expo du tag.
2. Comparer avec Chantier Dupont pris comme ligne de solde, noter un écart, terminer. Noter ce que l'app affiche, puis lire dans l'API locale :
   - le `PATCH { inPulpe: true }` de Chantier refusé en 400 (logs de l'API) ;
   - l'écart sans compte ;
   - Chantier `inPulpe: false` ;
   - aucune photo écrite par cette comparaison (`followAccounts` de v0.67.0 s'arrête au premier refus).
3. Retirer le worktree. Si une app du tag ne se construit pas, la noter « non pilotée » : la spec d'intégration de la phase 2 reste la preuve.

### `4)` Volume de la mise à jour CA11 en production (à faire par Maxime avant la mise en prod)

> La durée de la migration CA11 est bornée avant la mise en production.

1. Hors exécution : aucun exécuteur ni validateur ne lance cette tâche ni ne l'attend ; aucune commande ne vise une base liée.
2. Avant la mise en prod, Maxime compte en lecture seule, dans l'éditeur SQL du dashboard Supabase de production, avec les mêmes jointures que la migration (`template` / `monthly_budget` puis `user_default_account` par `user_id`), les `template_line` et les `budget_line` (`checked_at IS NULL`) où `account_id IS NULL AND asset_id IS DISTINCT FROM d.asset_id`.
3. Son nombre va dans `planner-notes.md` (« Measurement »).

### `5)` Clôture du plan

> Le plan dit ce qui est livré.

1. `status: implemented` dans `plan.md` une fois les tâches 1 à 3 vertes ; la tâche 4 reste ouverte pour Maxime et ne bloque pas la clôture.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chaque commande listée est verte sur le HEAD final, et le nombre de tests iOS exécutés est lu et non nul. |
| 2    | CA1 à CA11 sont vus avec les chiffres du ticket dans chaque app ; chacun est noté piloté à la main, couvert par un test, ou non vérifié. |
| 3    | Avec l'app `v0.67.0`, le suivi de Chantier est refusé en 400, l'écart est sans compte, Chantier n'est pas suivi, aucune photo n'est écrite, et ce que l'app affiche est noté ; sinon elle est notée « non pilotée » avec la spec comme preuve. |
| 4    | Non vérifiée par les agents : le nombre de production est noté par Maxime avant la mise en prod. |
| 5    | `plan.md` porte `status: implemented`. |
