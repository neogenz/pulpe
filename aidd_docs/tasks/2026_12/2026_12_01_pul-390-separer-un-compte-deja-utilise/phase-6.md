---
status: pending
---

# Instruction: Branche : vérifications d'ensemble et apps déjà installées (CA7)

## Architecture projection

```txt
.
└── aidd_docs/tasks/2026_12/2026_12_01_pul-390-separer-un-compte-deja-utilise/plan.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 à 5 en place ; `bun run supabase:reset` ; jeu d'essai du ticket sur la base locale | octobre finit sur 6’000, disponible de novembre 11’000 | system |
| Happy path | `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine | verts | cli |
| Happy path | Spec d'intégration de la phase 2 et suites SQL de `backend-nest/supabase/tests` | vertes ; chaque script imprime `ASSERTIONS PASSED` | cli |
| Happy path | Ticket rejoué sur le web, le simulateur iOS et l'app Android | CA1 à CA10 tels que le ticket les chiffre | browser |
| Edge case  | Après CA2, apps du tag `v0.67.0` construites contre l'API locale de la branche (CA7) | novembre : disponible 6’000, report 0, Carreleur absent | system |
| Edge case  | Utilisateur sans compte séparé qui renomme et supprime un compte du budget | détail, liste et réponse identiques à `origin/main` | api |
| Teardown   | `git worktree remove` du worktree `v0.67.0` ; `bun run supabase:reset` | base et worktrees remis | system |

## Tasks to do

### `1)` Vérifications de la branche

> Toute la branche passe les contrôles du dépôt.

1. `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine.
2. `cd backend-nest && bun run test:integration` (CLI Supabase épinglé de la story 1 en tête du `PATH`) ; boucle `psql` de `backend-nest/supabase/tests/README.md`.
3. iOS : `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' CODE_SIGNING_ALLOWED=NO`, cible `PulpeTests` entière, nombre exécuté lu.

### `2)` Le ticket dans les trois apps

> Chaque critère est vu dans l'app réelle.

1. Rejouer CA1 à CA6 et CA8 à CA10 sur le web, iOS et Android contre l'API locale, chacun noté piloté à la main ou couvert par un test.

### `3)` Les apps déjà installées (CA7)

> Une app d'avant l'epic affiche 6’000 et un report de 0 après CA2.

1. `git worktree add` au tag `v0.67.0`. iOS : schéma `PulpeLocal` et `Local.xcconfig` du tag (API locale), simulateur `Pulpe Tests`. Android : `.env` copié de `android/.env.example` du tag (`EXPO_PUBLIC_API_BASE_URL=http://localhost:3000/api/v1`, Supabase local), `adb reverse tcp:3000 tcp:3000` et `adb reverse tcp:54321 tcp:54321`, client de développement Expo du tag. Procédure prévue par la story 1 pour son CA32, pas encore exécutée : la faire ici.
2. Après CA2 sur la branche, ouvrir novembre dans les deux apps : disponible 6’000, report 0, Carreleur absent ; retirer le worktree. Si une des deux apps du tag ne se construit pas, le noter « non piloté » : la spec d'intégration de la phase 2 reste la preuve (elle lit le détail et applique la formule des apps installées).

### `4)` Clôture du plan

> Le plan dit ce qui est livré.

1. `status: implemented` dans `plan.md` une fois les trois tâches vertes.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Les commandes sortent en 0 ; nombre de tests iOS exécutés non nul. |
| 2 | Chaque CA rejoué a son résultat noté par plateforme. |
| 3 | Les deux apps `v0.67.0` affichent 6’000 et un report de 0 en novembre. |
| 4 | `plan.md` porte `status: implemented`. |
