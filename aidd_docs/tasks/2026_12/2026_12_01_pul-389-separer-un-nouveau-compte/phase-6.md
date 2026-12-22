---
status: pending
---

# Instruction: Branche : vérifications d'ensemble

## Architecture projection

```txt
.
└── aidd_docs/tasks/2026_12/2026_12_01_pul-389-separer-un-nouveau-compte/plan.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 à 5 commitées en local ; `bun run supabase:reset` | base locale au schéma de la branche | system |
| Happy path | `pnpm quality` puis `pnpm test` à la racine | verts | cli |
| Happy path | Suites SQL du dossier `supabase/tests` | chaque script imprime `ASSERTIONS PASSED` | cli |
| Happy path | Jeu d'essai du ticket rejoué de bout en bout sur l'API locale (web, simulateur iOS, app Android) | CA1 à CA32 tels que le ticket les chiffre | browser |
| Edge case  | Apps du tag v0.67.0 construites contre l'API locale de la branche (CA32) | disponible 6 000, Menuisier et Assurance chantier absents | system |
| Edge case  | Utilisateur sans compte séparé | budget, modèle, liste, export, assistant identiques à `origin/main` | api |
| Teardown   | `bun run supabase:reset` | base locale remise | system |

## Tasks to do

### `1)` Vérifications de la branche

> Toute la branche passe les contrôles du dépôt.

1. `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine.
2. Boucle `psql` de `backend-nest/supabase/tests/README.md` sur tous les scripts.
3. `node .github/scripts/check-migration-contract.cjs origin/main HEAD`.
4. iOS : `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' CODE_SIGNING_ALLOWED=NO` (cible `PulpeTests` entière, nombre exécuté lu).

### `2)` Recette du jeu d'essai

> Chaque critère est vu dans l'app réelle, et l'existant ne bouge pas.

1. Rejouer CA1–CA31 sur le web, iOS et Android contre l'API locale.
2. CA32 : `git worktree add` au tag `v0.67.0` ; y construire iOS `PulpeLocal` (simulateur `Pulpe Tests`) et le client Android de développement, tous deux pointés sur l'API locale de la branche ; rejouer CA8 et CA21 ; retirer ce worktree avec `git worktree remove` après.
3. Comparer, pour un utilisateur sans compte séparé, le détail d'un mois, la liste des budgets, l'export et `get_month` avec `origin/main`.

### `3)` Clôture du plan

> Le plan dit ce qui est livré.

1. `status: implemented` dans `plan.md` une fois les deux tâches vertes ; CA33 reste une étape de release (aucune variable Railway touchée).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Les quatre commandes sortent en 0 ; `Migration contract valid` ; nombre de tests iOS exécutés non nul. |
| 2 | Chaque CA rejoué a son résultat noté (piloté à la main ou couvert par un test) ; aucun écart avec `origin/main` sans compte séparé. |
| 3 | `plan.md` porte `status: implemented`. |
