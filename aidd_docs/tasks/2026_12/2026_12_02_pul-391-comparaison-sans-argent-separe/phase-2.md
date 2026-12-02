---
status: pending
---

# Instruction: Couche B : serveur (écart sur le compte par défaut, preuves d'intégration, mesure, docs)

## Architecture projection

```txt
.
├── backend-nest/src/
│   ├── common/utils/
│   │   ├── side-accounts.ts ✏️
│   │   └── side-accounts.spec.ts ✏️
│   ├── modules/asset/application/
│   │   ├── create-asset.use-case.ts ✏️
│   │   ├── create-asset.use-case.spec.ts ✏️
│   │   ├── update-asset.use-case.ts ✏️
│   │   └── update-asset.use-case.spec.ts ✏️
│   ├── modules/transaction/application/
│   │   ├── create-transaction.use-case.ts ✏️
│   │   └── create-transaction.use-case.spec.ts ✏️
│   ├── modules/asset/comparison-without-separated.integration.spec.ts ✅
│   └── modules/budget/application/recalculate-budget-balances.use-case.ts ✏️
└── docs/BUSINESS_RULES.md ✏️
```

`recalculate-budget-balances.use-case.ts` ne change que si la mesure de la tâche 4 dépasse le seuil.

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phase 1 en place ; `bun run supabase:reset` ; jeu d'essai du ticket créé par la spec d'intégration (Compte pro par défaut et suivi 5 000, Chantier Dupont séparé 20 000, Compte commun séparé 3 000, solde pointé de novembre 5 000) | base locale prête | system |
| Happy path | Écart de 60 créé sans `accountId`, comme les apps neuves (CA10) | `account_id` = Compte pro ; `latestValue` Compte pro 4 940 ; disponible −60 | api |
| Happy path | Menuisier 5 000 pointé, puis Carreleur 3 000 pointé sur Chantier (CA5, CA8) | `latestValue` Chantier 15 000, puis 12 000 | api |
| Happy path | Séparer Compte pro suivi, puis le remettre (CA1) | `inPulpe` `false` dans chaque réponse | api |
| Edge case  | `PATCH { inPulpe: true }` sur Chantier séparé ; créer un compte séparé avec `inPulpe: true` (CA1) | 400 `BUSINESS_RULE_VIOLATION` ; Chantier toujours non suivi, aucun compte créé | api |
| Happy path | Loyer 1 500 sur Compte pro (état laissé par CA11), pointé | `latestValue` Compte pro 3 500 | api |
| Edge case  | Écart avec `accountId: null` (apps v0.67.0) ; utilisateur sans compte par défaut | sans compte ; Compte pro reste 5 000 | api |
| Edge case  | App d'avant PUL-378 : écart sans clé, puis photo 24 940 enregistrée après | écart sur Compte pro, `latestValue` 24 940 (pas compté deux fois) | api |
| Edge case  | 36 mois chacun avec une prévision non pointée sur le compte par défaut ; calcul à blanc puis `PATCH` qui le sépare | chaque `ending_balance` recalculé ; durées notées, chacune sous 5 s | api |
| Teardown   | `afterAll` supprime l'utilisateur de test ; `bun run supabase:reset` | base remise | system |

## Tasks to do

### `1)` L'écart prend le compte par défaut (CA10)

> Le serveur ne reconnaît plus l'écart à son nom : il suit la règle commune du compte par défaut.

1. `create-transaction.use-case.ts` : retirer `isUnmarkedReconciliationGap`, `RECONCILIATION_GAP_NAMES` et la mention CA44 du commentaire de `accountId` ; un réel rattaché garde son exception (CA4).
2. `create-transaction.use-case.spec.ts` : le `it.each` CA44 s'inverse (écart sans `accountId` → compte par défaut, lu une fois) ; « a movement named like the gap but not yet checked » devient redondant et part ; « an explicit « Aucun » stays without account » reste (apps v0.67.0).
3. Casser une fois : remettre la condition de nom ; la spec inversée doit échouer.

### `2)` Refuser de suivre un compte séparé (CA1)

> L'API refuse ce que la liste de la comparaison ne propose pas : un compte séparé n'est jamais suivi.

1. `common/utils/side-accounts.ts` : `assertFollowable(account, requested, stored, context)` à côté de `assertAccountChoice`, même erreur (`BUSINESS_RULE_VIOLATION`, 400, `rule: 'a separated account cannot be followed'`).
   - Ne contrôle que si `inPulpe: true` est demandé et que le compte n'était pas suivi, ou que le même patch envoie `separatedFromBudget` ou `archived` ; sinon il passe sans contrôle, comme `assertAccountChoice` pour la valeur stockée.
   - Le compte tel qu'il sera après la requête doit être dans `own` ou `owe` de `accountChoices([compte], { list: 'reconcile', currency: compte.currency })` (la fonction partagée de la phase 1 ; sa propre devise, car la règle vise le côté et l'archivage, pas la devise du budget que le serveur ne lit pas ici).
2. `UpdateAssetUseCase.execute` : le contrôle avant toute écriture, sur le compte stocké lu par `repo.findAll()` ; une seule lecture partagée avec `#sideChange` quand les deux en ont besoin.
3. `CreateAssetUseCase.execute` : le même contrôle sur le compte à créer (stocké : non suivi), avant `insertAsset`.
4. Specs :
   - `side-accounts.spec.ts` : séparé refusé ; côté budget accepté ; `{ separatedFromBudget: false, inPulpe: true }` sur un compte séparé accepté ; `{ separatedFromBudget: true, inPulpe: true }` sur un compte suivi refusé ; `inPulpe` absent ou `false` jamais contrôlé.
   - `update-asset.use-case.spec.ts` : refus, `repo.update` jamais appelé ; `{ separatedFromBudget: true }` seul sur un compte suivi passe.
   - `create-asset.use-case.spec.ts` : refus, `insertAsset` jamais appelé.
5. Casser une fois : retirer l'appel de `UpdateAssetUseCase`, puis celui de `CreateAssetUseCase` ; chaque spec de refus doit échouer.

### `3)` Preuves d'intégration sur le jeu d'essai (CA1, CA5, CA8, CA10, CA11)

> Ce que les apps liront (`GET /v1/assets`, détail du mois) donne les chiffres du ticket.

1. `comparison-without-separated.integration.spec.ts`, patron de `account-side-change.integration.spec.ts` (mêmes doubles de chiffrement `enc:N`, `ensureSupabaseAvailable`, use cases réels).
2. CA1 :
   - `UpdateAssetUseCase` sépare Compte pro suivi : réponse `inPulpe: false`, `GET /v1/assets` idem.
   - Le remettre dans le budget : toujours `false`.
   - `UpdateAssetUseCase` avec `{ inPulpe: true }` sur Chantier séparé : 400 `BUSINESS_RULE_VIOLATION`, Chantier toujours `inPulpe: false` en base.
   - `CreateAssetUseCase` avec `inPulpe: true` et `separatedFromBudget: true` : 400, aucun compte créé.
3. CA5, CA8 : Menuisier 5 000 pointé, puis Carreleur 3 000 pointé, sur Chantier → `latestValue` 15 000, puis 12 000 ; Compte pro et le solde pointé du budget ne bougent pas.
4. CA10 :
   - `CreateTransactionUseCase` reçoit l'écart « Écart avec mes comptes » 60, `kind: 'expense'`, pointé, sans `accountId` : `account_id` = Compte pro, `latestValue` 4 940, disponible du détail −60 (`BudgetFormulas.calculateAllMetrics`).
   - Avec `accountId: null` : sans compte.
   - Sans compte par défaut : sans compte, Compte pro 5 000.
   - Écart sans clé puis photo 24 940 avec `recorded_at` après le pointage : `latestValue` 24 940.
5. CA11 (conséquence serveur) : Loyer 1 500 posé sur Compte pro, pointé → `latestValue` 3 500, solde pointé 3 500.

### `4)` Mesurer la séparation du compte par défaut après CA11

> Le coût du recalcul de tout l'historique est connu et borné.

1. Dans la même spec : 36 budgets mensuels, chacun avec une prévision non pointée sur le compte par défaut, ce que la migration laisse.
2. Chronométrer `GetAssetBudgetImpactUseCase` puis `UpdateAssetUseCase` (`separatedFromBudget: true`).
3. Vérifier que les 36 `ending_balance` sont réécrits, et noter les deux durées dans `planner-notes.md` (§ Mesure).
4. Si l'une dépasse 5 s : `computeEndingBalances` et `persistEndingBalances` traitent les mois par tranches de 6 (boucle `for` sur des tranches, chaque tranche en `Promise.all`) ; relancer la mesure et la noter.

### `5)` Règles métier

> `docs/BUSINESS_RULES.md` dit la nouvelle comparaison, dans le même changement.

1. Appliquer les mises à jour listées dans `planner-notes.md` (§ `docs/BUSINESS_RULES.md`) aux lignes 22-23, 72, 80, 81 et 82, repérées par leur texte.

### `6)` Preuves de la couche

> Les suites serveur passent sur l'état final.

1. `cd backend-nest && bun test src/modules/transaction src/modules/asset/application src/common/utils/side-accounts.spec.ts`.
2. `cd backend-nest && RUN_INTEGRATION_TESTS=true bun --env-file=.env.local test src/modules/asset/comparison-without-separated.integration.spec.ts` précédé de `SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase` (`aidd_docs/memory/testing.md`) ; `bun run supabase:reset` reste la seule commande Supabase tapée.
3. `cd backend-nest && bun run lint:arch`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Une création libre, pointée, nommée « Écart avec mes comptes » (ou un ancien nom) sans `accountId` prend le compte par défaut ; avec `accountId: null` elle reste sans compte ; la spec échoue si la condition de nom revient. |
| 2    | `inPulpe: true` sur un compte séparé après la requête, en création comme en `PATCH`, rend 400 `BUSINESS_RULE_VIOLATION` sans rien écrire ; remettre dans le budget et suivre dans le même patch passe ; séparer un compte suivi passe ; chaque spec de refus échoue quand son appel est retiré. |
| 3    | Sur la base locale : séparer un compte suivi rend `inPulpe: false` et le remettre ne le suit pas ; suivre Chantier séparé ou créer un compte séparé suivi rend 400 sans rien écrire ; Chantier vaut 15 000 puis 12 000 après les pointages ; l'écart de 60 sans clé met Compte pro à 4 940 et le disponible à −60 ; avec `null` ou sans défaut, Compte pro reste 5 000 ; une photo après l'écart fait foi ; le loyer pointé met Compte pro à 3 500. |
| 4    | Les 36 mois sont recalculés ; les deux durées sont écrites dans `planner-notes.md` ; au-delà de 5 s, la version par tranches de 6 est en place et remesurée. |
| 5    | `docs/BUSINESS_RULES.md` ne dit plus que la comparaison enregistre un solde tapé, ni que l'écart reste sans compte, et décrit « Pour ton budget », les propositions des comptes choisis, CA1 et la migration CA11. |
| 6    | Les trois commandes sont vertes sur l'état final. |
