---
status: pending
---

# Instruction: Phase 6 — Vérifications d'ensemble, parité multiplateforme et contrôles pré-PR

## Architecture projection

```txt
.
└── docs/
    └── BUSINESS_RULES.md ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Toutes les phases 1 à 5 terminées sur la branche `fix/pul-388-retours`, Supabase local démarré avec la migration appliquée | arbre de travail prêt pour la validation complète multi-couches | cli |
| Happy path | Exécuter la batterie complète des contrôles contributeur (`pnpm build:shared`, `pnpm test`, `pnpm quality`, `pnpm build:frontend`, `pnpm deps:check`, tests SQL `psql`, `bun run test:integration`, `xcodebuild test`) | toutes les commandes passent à 0 erreur, `pnpm test:lexicon` et `pnpm test:migration-contract` au vert, `xcodebuild` affiche `** TEST SUCCEEDED **` avec nombre de tests > 0 | cli |
| Happy path | Rejouer les 4 scénarios utilisateur (virement `Compte courant → 3ème pilier` 4 500 CHF, virement `3ème pilier → Compte courant` 2 000 CHF, `+` rapide Épargne `Versée sur 3ème pilier`, sélection d'un compte séparé dans `Compte` avec note « hors budget » + skeletons mobiles) sur Web, simulateur iOS et émulateur Android | montants, libellés, aperçus d'impact, historiques de compte et skeletons strictement cohérents entre les plateformes | browser |
| Edge case | Vérifier la rétrocompatibilité `v0.67.0` (payload `POST /v1/transactions` sans `assetId`, lecture `GET /v1/budgets/:id/details` et `GET /v1/assets` sur comptes existants) | aucune régression sur les anciens clients et aucune donnée existante altérée | api |
| Teardown | Vérifier `git status` et l'absence de fichiers temporaires ou binaires dans `aidd_docs/tasks/` | branche propre prête pour revue / PR | cli |

## Tasks to do

### `1)` Exécuter tous les contrôles contributeur du monorepo et du backend

> Tous les garde-fous automatiques exigés par `package.json` et `CLAUDE.md` passent avant l'ouverture de la PR.

1. Depuis la racine du worktree : exécuter `pnpm build:shared`, `pnpm test`, `pnpm quality` (couvre `type-check`, `lint`, `lint:arch`, `format:check`, `test:migration-contract`, `test:lexicon`, `test:ci-security`, `test:public-surface`), `pnpm build:frontend` (contrôle `strictTemplates`) et `pnpm deps:check`.
2. Depuis `backend-nest/` : exécuter la boucle `psql -v ON_ERROR_STOP=1` sur `supabase/tests/*.sql` et `bun run test:integration`.
3. Depuis `ios/` : exécuter `xcodebuild test` sur la suite `PulpeTests` (vérifier `** TEST SUCCEEDED **` et le nombre de tests exécutés > 0) ainsi que SwiftLint.

### `2)` Vérifier la parité multiplateforme et la documentation finale

> Les 4 retours de PUL-396 sont rejoués sur les surfaces réelles et `docs/BUSINESS_RULES.md` reflète exactement le code livré.

1. Rejouer les scénarios clés (skeletons iOS/Android, virement `Compte courant ↔ 3ème pilier` avec mois existant et mois sans budget, `+` rapide Épargne/Dépense `Versée sur`, édition `Tiré de` sur Revenu libre déjà lié, libellés directionnels et note « hors budget ») sur Web, simulateur iOS et émulateur Android.
2. Relire `docs/BUSINESS_RULES.md` face au diff final et ajuster tout écart éventuel, puis vérifier `git status` (aucun binaire ni scratch dans `aidd_docs/tasks/`).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `pnpm build:shared`, `pnpm test`, `pnpm quality`, `pnpm build:frontend`, `pnpm deps:check`, tous les scripts `supabase/tests/*.sql`, `bun run test:integration`, SwiftLint et `xcodebuild test` (`** TEST SUCCEEDED **`) passent tous sans erreur ni skip. |
| 2 | Les 4 retours de PUL-396 sont vérifiés de bout en bout sur les plateformes concernées, `docs/BUSINESS_RULES.md` correspond exactement au comportement implémenté, et la branche ne contient aucun fichier temporaire. |
