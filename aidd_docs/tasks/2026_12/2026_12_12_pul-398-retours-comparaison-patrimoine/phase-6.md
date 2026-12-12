---
status: pending
---

# Instruction: Phase 6 — Web : vérification complète, revue indépendante, PR brouillon et test de Maxime sur l'aperçu Vercel (ARRÊT)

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
| Setup | Phases 2 à 5 commitées localement sur `fix/pul-398-retours-comparaison-patrimoine`, arbre propre (`git status --short` vide hors `prototypes/` exclu) | dernier commit = celui à vérifier | cli |
| Happy path | Contrôles du dépôt sur ce dernier commit | tous verts | cli |
| Happy path | Chaque CA web joué dans l'app locale puis sur l'aperçu Vercel | tableau CA → résultat → capture, séparant main / tests seuls / non vérifié | browser |
| Happy path | Revue indépendante limitée aux commits du lot (`git log origin/main..HEAD`) | défauts corrigés ou justifiés, revue relancée sur le correctif | cli |
| Edge case | Un contrôle ou un CA échoue | correction dans la phase d'origine (commit de correction), puis tout ce tableau rejoué depuis le nouveau dernier commit | cli |
| Teardown | Compte de test staging remis dans son état de départ (coches, compte par défaut, archives) | état d'avant le test | browser |

## Tasks to do

### `1)` Contrôles du dépôt sur le dernier commit

> Les garde-fous exigés avant une PR passent sur l'état exact qui sera poussé.

1. Depuis la racine du worktree : `pnpm build:shared`, `pnpm test`, `pnpm quality` (type-check, lint dont frontières de couches, format, `test:lexicon`, `test:public-surface`, `test:ci-security`), `pnpm build:frontend` (seul contrôle des gabarits `strictTemplates`) et `pnpm deps:check`.
2. `cd frontend && pnpm exec playwright test e2e/tests/features/account-reconciliation.spec.ts e2e/tests/features/net-worth.spec.ts`.
3. iOS (jumeau de `comparisonScreen` changé en phase 2) : `cd ios && xcodegen generate --use-cache` puis `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -only-testing:PulpeTests/AccountReconciliationTests CODE_SIGNING_ALLOWED=NO`, nombre de tests exécutés > 0.
4. Pour chaque nouvelle règle (garde `onList`, place des lignes touchées, Retour absent sur l'étape 1, Rejouer en mouvement réduit, badge bouton, Annuler de l'archivage), vérifier dans le rapport de la phase concernée qu'elle a été cassée une fois et qu'un test a échoué ; sinon le faire ici.

### `2)` Revue indépendante et passe sur les commentaires

> Un regard qui n'est pas celui de l'auteur relit uniquement les commits du lot.

1. Lancer un sous-agent de revue (sans le raisonnement de l'auteur, avec le diff `git diff origin/main...HEAD` et le lien vers ce plan) limité aux commits du lot ; corriger chaque défaut confirmé dans un commit de correction local, ou le justifier.
2. Passe sur les commentaires du diff : un commentaire seulement là où le code ne montre pas le pourquoi, une phrase simple, aucun en-tête qui répète un nom.

### `3)` Jouer chaque critère web dans l'app réelle

> Chaque CA web a une preuve récente, prise après le dernier changement.

1. App locale (skill `verify` ou `dev-browser --headless`), compte de test staging de PUL-388 : jouer CA1 à CA18, CA20 à CA33 selon la colonne « Preuve dans l'app réelle » du tableau de couverture de `plan.md`, à 1280×800 et 375×812, clair et sombre, plus les 5 tailles de CA18 en `fr` et `de`.
2. Comportements existants qui lisent un état que le lot écrit autrement : page budget et Accueil après une décoche faite dans la comparaison (pointage, « Solde pointé », report), Réglages après un compte par défaut choisi ou retiré depuis Mon patrimoine, formulaire d'ajout (préremplissage de « Pris sur ») après un « Annuler » d'archivage ; comparer avec `origin/main` en cas de doute.
3. Écrire dans `plan.md`, sous le tableau de couverture, la ligne d'état web de chaque CA : joué à la main (capture dans `.tmp/`), couvert seulement par les tests, ou non vérifié.

### `4)` PR brouillon et test de Maxime (ARRÊT)

> Maxime teste le web sur l'aperçu Vercel avant tout portage mobile.

1. Montrer à Maxime le résumé (CA joués, écarts, résultats de revue) et demander son feu vert explicite pour pousser ; sans ce feu vert, rien n'est poussé.
2. Après le feu vert : `git push -u origin fix/pul-398-retours-comparaison-patrimoine`, puis PR brouillon en français avec le skill `aidd-vcs:02-pull-request` (titre et description du lot, lien PUL-398, sans liste de suivis), et surveiller soi-même le déploiement d'aperçu Vercel et la CI jusqu'à leur fin.
3. Donner à Maxime l'URL de l'aperçu et la liste des scénarios à tester. ARRÊT jusqu'à sa validation. Ses retours deviennent des tâches des phases 2 à 5 (corrigées, recommitées, ce tableau rejoué), puis de nouveau cet arrêt.
4. Une fois validé : commit local de `plan.md` (statut et lignes d'état) `docs(plan): PUL-398 web validé sur l'aperçu`, poussé sur la PR avec le feu vert de Maxime.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Sur le dernier commit, `pnpm build:shared`, `pnpm test`, `pnpm quality`, `pnpm build:frontend`, `pnpm deps:check`, les deux e2e et `AccountReconciliationTests` (tests exécutés > 0) passent, et chaque nouvelle règle a été vue en échec une fois. |
| 2 | La revue indépendante porte seulement sur les commits du lot ; chaque défaut confirmé est corrigé ou justifié ; aucun commentaire inutile dans le diff. |
| 3 | Chaque CA web a sa ligne d'état dans `plan.md` (main, tests seuls, non vérifié) avec capture pour ce qui est joué, et les comportements voisins listés sont inchangés. |
| 4 | La branche est poussée et la PR brouillon ouverte seulement après le feu vert de Maxime, l'aperçu Vercel est prêt, et Maxime a validé le web avant le début de la phase 7. |
