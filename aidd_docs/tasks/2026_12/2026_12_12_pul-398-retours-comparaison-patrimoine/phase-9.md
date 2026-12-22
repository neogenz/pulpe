---
status: in-progress
---

# Instruction: Phase 9 — Vérification finale multiplateforme, revue indépendante du lot, prêt pour le merge unique

## Architecture projection

```txt
.
└── aidd_docs/
    └── tasks/
        └── 2026_12/
            └── 2026_12_12_pul-398-retours-comparaison-patrimoine/
                └── plan.md ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Phases 2 à 8 commitées, arbre propre, branche à jour avec `origin/main` (si une synchronisation a lieu, tout ce tableau repart de zéro) | dernier commit = état à merger | cli |
| Happy path | Tous les contrôles du dépôt sur ce dernier commit | tous verts | cli |
| Happy path | Les mêmes scénarios rejoués sur web, iOS et Android | mêmes textes, montants et comportements sur les trois | system |
| Happy path | Revue indépendante limitée aux commits du lot | défauts corrigés ou justifiés | cli |
| Edge case | Écart de parité entre plateformes | corrigé dans la phase de la plateforme fautive, puis ce tableau rejoué | cli |
| Teardown | Compte de test remis dans son état de départ, aucun fichier temporaire suivi par git (`prototypes/` et `.tmp/` hors suivi) | branche propre | cli |

## Tasks to do

### `1)` Contrôles complets sur le dernier commit

> Toutes les vérifications exigées passent sur l'état exact qui sera mergé.

1. Racine : `pnpm build:shared`, `pnpm test`, `pnpm quality`, `pnpm build:frontend`, `pnpm deps:check` ; `cd frontend && pnpm exec playwright test e2e/tests/features/account-reconciliation.spec.ts e2e/tests/features/net-worth.spec.ts`.
2. iOS : `cd ios && xcodegen generate --use-cache`, `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' CODE_SIGNING_ALLOWED=NO` sur `PulpeTests` (tests exécutés > 0), `swiftlint lint --strict --quiet` sur les fichiers du lot.
3. Android : `pnpm --filter pulpe-android test` et `pnpm --filter pulpe-android quality`.
4. Vérifier dans les rapports des phases 2 à 8 que chaque nouvelle règle (web, jumeau Swift de `comparisonScreen`, iOS, Android) a été vue en échec une fois ; sinon le faire ici.

### `2)` Parité et non-régression sur les trois plateformes

> Le lot dit la même chose partout, et l'existant qui lit ce qu'il écrit n'a pas bougé.

1. Rejouer sur web, iOS et Android : une comparaison avec coche, décoche, écart 0 et « Continuer » ; les 3 guides scène par scène avec Retour, Rejouer (et swipe sur mobile) ; le menu d'un compte avec compte par défaut, Archiver puis Annuler ; clair et sombre, mouvement réduit.
2. Rejouer CA33 sur les trois plateformes : noter un écart, « Laisser comme ça », « pareil des deux côtés », salaire en avance, comptes séparés choisis, comparaison limitée au mois courant, désarchivage depuis « Voir les archives », suppression d'un compte séparé avec mouvements, compte par défaut dans Réglages et préremplissage de « Pris sur ».
3. Mettre à jour dans `plan.md` la ligne d'état de chaque CA par plateforme (joué à la main avec capture, tests seuls, non vérifié).

### `3)` Revue indépendante et livraison

> Le lot est relu par un regard neuf et prêt pour un seul merge.

1. Sous-agent de revue indépendant sur `git diff origin/main...HEAD` (commits du lot seulement, sans le raisonnement de l'auteur) ; corriger ou justifier chaque défaut confirmé, puis rejouer la tâche 1.
2. Passe sur les commentaires du diff (un commentaire seulement pour un pourquoi invisible dans le code).
3. Commit local `docs(plan): PUL-398 vérifié sur web, iOS et Android` ; montrer à Maxime le rapport (main / tests seuls / non vérifié) et demander son feu vert pour pousser et sortir la PR du brouillon. Le merge reste à Maxime.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Sur le dernier commit, contrôles racine, e2e web, suite iOS complète (tests exécutés > 0), SwiftLint, tests et `quality` Android passent. |
| 2 | Les mêmes scénarios donnent les mêmes textes, montants et comportements sur les trois plateformes, CA33 est inchangé partout, et `plan.md` porte l'état de chaque CA par plateforme. |
| 3 | La revue indépendante ne laisse aucun défaut confirmé ouvert, les commentaires sont utiles, et rien n'est poussé ni sorti du brouillon sans le feu vert de Maxime. |
