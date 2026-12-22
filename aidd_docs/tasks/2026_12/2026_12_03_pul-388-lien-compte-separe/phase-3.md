---
status: pending
---

# Instruction: PUL-391 frontend : champ du compte séparé, « Modifier » d'un compte qui porte, comparaison (coche d'office, alerte, mois précédents)

## Architecture projection

```txt
.
└── frontend/projects/webapp/
    ├── public/i18n/
    │   ├── fr.json ✏️
    │   ├── en.json ✏️
    │   ├── de.json ✏️
    │   └── it.json ✏️
    └── src/app/
        ├── core/budget/
        │   ├── budget-api.ts ✏️
        │   └── budget-api.spec.ts ✏️
        ├── testing/net-worth-fixtures.ts ✏️
        ├── feature/
        │   ├── current-month/current-month.ts ✏️
        │   ├── budget/budget-details/budget-details-page.ts ✏️
        │   └── net-worth/components/
        │       ├── asset-form-dialog.ts ✏️
        │       ├── asset-form-dialog.spec.ts ✏️
        │       ├── asset-form-dialog.schema.ts ✏️
        │       └── asset-form-dialog.schema.spec.ts ✏️
        └── pattern/reconcile-accounts/
            ├── reconcile-accounts-dialog.ts ✏️
            ├── reconcile-accounts-dialog.html ✏️
            ├── reconcile-accounts-dialog.service.spec.ts ✏️
            ├── reconcile-accounts-dialog.spec.ts ✏️
            ├── reconcile-compare-step.ts ✏️
            └── reconcile-compare-step.spec.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Specs Vitest, flag `net_worth` allumé, devise CHF, 12 novembre ; Compte pro (budget, suivi, 5 000), Chantier Dupont (séparé, 20 000), Compte commun (séparé, 3 000), solde pointé de novembre 5 000 (`testing/net-worth-fixtures.ts`) | dialogues prêts | cli |
| Happy path | Modifier Chantier Dupont, « Son argent est sur » → Compte pro, enregistrer | `PATCH { holdingAccountId: <Compte pro> }` seul | browser |
| Happy path | Chantier Dupont porté par Compte pro ; Modifier Compte pro | « À la banque » prérempli 25 000, « Dont Chantier Dupont −20 000 », « Pour ton budget 5 000 » | browser |
| Happy path | Taper 26 000, enregistrer | photo de 6 000 (`POST /v1/assets/snapshots`), aucun `PATCH` | browser |
| Happy path | Comparer avec la ligne Compte pro, taper 25 000 | Chantier Dupont coché d'office ; « À la banque 25 000 », « Dont Chantier Dupont −20 000 », « Pour ton budget 5 000 », aucun écart | browser |
| Happy path | Sans lien, taper 25 000 (décision C) | « Tes comptes ont 20 000 de plus que Pulpe » et « Chantier Dupont vaut 20 000 : son argent est sur ce compte ? » ; « Oui, le retirer » → coché, aucun écart | browser |
| Happy path | « Carreleur » 3 000 non pointé sur Chantier Dupont en octobre, Chantier coché, taper 22 000 (décision D) | « Pour ton budget 2 000 », écart −3 000, « Carreleur, octobre » proposé ; le pointer → toggle par id, Chantier Dupont 17 000, « Pour ton budget 5 000 », aucun écart | browser |
| Edge case  | Formulaire d'un compte du budget, d'une dette séparée ; flag éteint ; création | aucun champ « Son argent est sur » (la création le reçoit en phase 8) | browser |
| Edge case  | « Son argent est sur » inchangé ; remis sur « Aucun » ; « Compter dans mon budget du mois » repassé à oui | rien envoyé pour le lien ; `holdingAccountId: null` ; lien non envoyé | browser |
| Edge case  | Modifier Compte pro sans toucher la valeur ; taper 15 000 | aucune photo ; « Pour ton budget −5 000 », photo −5 000 | browser |
| Edge case  | Comparaison : décocher Chantier dans « Choisir » ; retirer la ligne Compte pro ; ajouter une ligne sur Compte pro ; une ligne libre | écart +20 000 et l'alerte ; Chantier décoché ; recoché ; rien de coché par elle | browser |
| Edge case  | Écart de 20 000 avec deux lignes de solde ; écart 0 ; Chantier déjà coché | « … sur un de ces comptes ? » ; aucune alerte ; aucune alerte | browser |
| Edge case  | Mois précédents : décembre jamais, octobre 2025 (« Carreleur, octobre 2025 »), Chantier non coché, lecture en échec, aucun compte séparé | jamais lu ni montré ; année ajoutée ; rien proposé ; aucune ligne, rien bloqué ; route jamais appelée | browser |
| Edge case  | Specs existantes du formulaire et de la comparaison (sans compte porteur) | vertes, mêmes chiffres | cli |
| Teardown   | Fin des specs | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ Modifier Chantier Dupont                      │
│ (1) Nom · Type · Valeur · Découvert           │
│ (2) [x] Compter dans mon budget du mois : non │
│ (3) Son argent est sur [ Compte pro        ▾ ]│
│     Le compte du budget où cet argent se      │
│     trouve à la banque.                       │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ Modifier Compte pro                           │
│ (4) À la banque          [ 25 000        CHF ]│
│     [ ] Solde négatif (découvert)             │
│ (5) Dont Chantier Dupont            −20 000   │
│     Pour ton budget                   5 000   │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ Comparer avec mes comptes · étape 2           │
│ (6) À la banque 22 000                        │
│     Dont Chantier Dupont −20 000              │
│     Pour ton budget 2 000 · Écart −3 000      │
│ (7) Compte commun vaut 3 000 : son argent est │
│     sur ce compte ?        [ Oui, le retirer ]│
│ (8) Carreleur, octobre        −3 000 [Pointer]│
│     Courses                     −80  [Pointer]│
└──────────────────────────────────────────────┘
```

1. Champs existants du formulaire d'un compte.
2. Réglage existant ; le champ (3) ne s'affiche que sur « non ».
3. Champ nouveau « Son argent est sur », « Aucun » en premier, avec son aide ; formulaire de modification d'un compte séparé `own` seulement.
4. Le champ valeur existant, libellé « À la banque » et prérempli par `bankBalance` quand le compte porte un compte séparé actif.
5. Lignes en lecture « Dont … » par compte porté et « Pour ton budget », recalculées à chaque frappe, mêmes clés que la comparaison.
6. Bloc existant de l'étape 2.
7. Alerte de la décision C, une ligne par compte qui vaut exactement l'écart, avec son bouton.
8. Propositions existantes ; une ligne d'un mois précédent porte « {nom}, {mois} ».

## Tasks to do

### `1)` « Son argent est sur » dans le formulaire d'un compte séparé

> Le lien se pose et se change là où le compte se dit séparé.

1. `asset-form-dialog.schema.ts` : `AssetFormValue.holdingAccountId: string | null` ; `holdingAccountRequest(value, original)` → `{ list: 'holdingAccount', accountId: original.id, currency, selectedId: original.holdingAccountId }` ; `buildAssetEdit` envoie `holdingAccountId` quand il diffère de `original.holdingAccountId ?? null`, jamais quand `countedInBudget` repasse à oui.
2. `asset-form-dialog.ts` : `#initialValue` (`:584-611`) lit le lien ; sous le réglage « Compter dans mon budget du mois » (`:228-250`), en modification, flag allumé, `own`, réglage sur non : `pulpe-account-picker-field` avec `[request]`, `noneKey="netWorth.link.none"`, `labelKey="netWorth.form.holdingAccount"`, `hintKey="netWorth.form.holdingAccountHint"`, `testId="asset-holding-account"`.
3. Clés `netWorth.form.holdingAccount` et `netWorth.form.holdingAccountHint` dans `fr.json`, `en.json`, `de.json`, `it.json` (textes de `planner-notes.md`).

### `2)` « Modifier » d'un compte qui porte de l'argent séparé

> Je tape ce que la banque affiche ; Pulpe retire ce qui est aux comptes séparés et garde le reste.

1. `asset-form-dialog.schema.ts` : `buildAssetEdit(value, original, held)` : avec `held` non vide et « Compter dans mon budget du mois » toujours sur oui (repassé à non dans la même modification, le compte ne porte plus rien et la valeur tapée est enregistrée entière), la valeur tapée est le solde bancaire et la photo vaut `bankBreakdown({ totalCents: toCents(signed), realizedBalance: 0, chosen: held }).forBudget`, envoyée seulement si elle diffère de `latestValue`.
2. `asset-form-dialog.ts` : `held = accountsHeldOn(this.#data.assets, [asset.id])` pour un `own` du budget ; `#initialValue` prérempli `bankBalance` (valeur absolue et case découvert) ; libellé `currentMonth.reconcile.compare.atBank` ; sous la case, une ligne `currentMonth.reconcile.compare.separatedLine` par compte porté avec `−valeur`, puis `currentMonth.reconcile.compare.forBudget` ; l'appel de `buildAssetEdit` (`:530`) passe `held`.

### `3)` La comparaison coche d'office et signale l'écart égal à un compte

> Les comptes séparés liés aux lignes de solde partent cochés, et un écart qui vaut exactement un compte séparé non coché le dit.

1. `reconcile-accounts-dialog.ts` : `#chosenIds` (`:216`) démarre à `accountsHeldOn(separated, ids des lignes 'asset')` ; ajout, retrait ou changement de compte d'une ligne ajoute ou retire ce que ce compte porte ; le commentaire « One-off » dit que le choix n'est pas gardé mais part du lien enregistré.
2. `reconcile-compare-step.ts` : `Comparison.gapMatches` = `gapMatchingAccounts(gap, separated, chosenIds)` ; sous l'écart, une ligne par compte (`currentMonth.reconcile.compare.gapMatchesOne` ou `gapMatchesMany` selon le nombre de lignes de solde) et le bouton `currentMonth.reconcile.compare.gapMatchesTake` qui émet l'id ; `reconcile-accounts-dialog.html` le relie à une méthode qui ajoute l'id aux choisis puis relit les valeurs (`#readSeparated`, `:478-497`).
3. Clés `gapMatchesOne`, `gapMatchesMany`, `gapMatchesTake` dans les quatre catalogues.

### `4)` Les mouvements non pointés des mois précédents

> Sous chaque compte séparé coché, ce qui reste à pointer d'avant est proposé avec son mois.

1. `budget-api.ts` : `earlierSeparatedMovements$(budgetId)` lu par `earlierSeparatedMovementsResponseSchema`, à côté du lecteur du détail (`:125-140`) ; spec.
2. `ReconcileAccountsDialogData.budgetId` passé par `current-month.ts` (`:1061`) et `budget-details-page.ts`, et ajouté aux données de `reconcile-accounts-dialog.service.spec.ts` (`:92`) ; à l'ouverture, si « Choisir » propose un compte, le dialogue lit la route ; un échec laisse la liste vide sans message.
3. `reconcile-compare-step.ts` : `ComparisonInput.earlier` ; ses sections s'ajoutent aux listes de `SeparatedCandidates` (`:134-144`) et à `chosenUncheckedMovements` ; `SuggestionRow.month: { month, year } | null` ; libellé « {nom}, {mois} » (`currentMonth.reconcile.compare.earlierRow`, mois par `Intl.DateTimeFormat(locale, { month: 'long' })` comme `dashboard-month-recap.ts:115-119`, année ajoutée si elle diffère du mois comparé), aucune ligne « prévue ce mois » pour une prévision ; clé `earlierRow` dans les quatre catalogues.
4. `reconcile-accounts-dialog.ts` `check` (`:452-466`) : une ligne d'un mois précédent passe par `toggleBudgetLineCheck$` ou `toggleTransactionCheck$`, sort de la liste locale, puis la route et les valeurs des comptes choisis sont relues ; une ligne du mois garde `data.checkItem`.

### `5)` Preuves de la couche

> Chaque comportement nouveau a vu son test rouge une fois.

1. Specs : `asset-form-dialog.schema.spec.ts` (lien envoyé ou non, photo `forBudget`, 26 000 → 6 000, 15 000 → −5 000, valeur intacte → rien), `asset-form-dialog.spec.ts` (champ visible ou absent, préremplissage 25 000, lignes « Dont » et « Pour ton budget »), `reconcile-compare-step.spec.ts` (alerte, deux formulations, libellé avec et sans année, mois suivant jamais), `reconcile-accounts-dialog.spec.ts` (coche d'office, ajout et retrait de ligne, « Oui, le retirer », pointage d'un mois précédent par l'API, échec de lecture silencieux).
2. Casser une fois puis rétablir : l'amorce des choisis ; le retrait au retrait de ligne ; la condition `held` du préremplissage ; la soustraction de la photo ; l'égalité de l'alerte ; le routage du pointage d'un mois précédent.
3. `cd frontend && pnpm run typecheck:spec && pnpm exec ng test --include 'src/app/feature/net-worth/**' --include 'src/app/pattern/reconcile-accounts/**' --include 'src/app/core/budget/**'` (une à une si `ng test` refuse plusieurs `--include`), `pnpm quality` à la racine, `pnpm test:lexicon`.
4. Commit `PUL-391 feat(web): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Le formulaire de modification de Chantier Dupont affiche « Son argent est sur » avec « Aucun », Compte pro et Revolut, jamais Carte ni Compte commun ; choisir Compte pro envoie `{ holdingAccountId }` seul ; « Aucun » envoie `null` ; le champ est absent sur Compte pro, une dette et flag éteint ; la création le reçoit en phase 8. |
| 2    | Modifier Compte pro qui porte Chantier Dupont prérempli 25 000 « À la banque », montre « Dont Chantier Dupont −20 000 » et « Pour ton budget 5 000 » ; 26 000 enregistre 6 000, 15 000 enregistre −5 000, sans frappe rien n'est enregistré ; sans compte porté le formulaire reste celui d'aujourd'hui. |
| 3    | Avec la ligne Compte pro et 25 000, Chantier Dupont est coché et l'écart est nul ; le décocher montre +20 000 et « Chantier Dupont vaut 20 000 : son argent est sur ce compte ? » ; « Oui, le retirer » ramène l'écart à 0 ; retirer la ligne décoche Chantier. |
| 4    | Avec « Carreleur » d'octobre et 22 000, « Carreleur, octobre » est proposé ; le pointer appelle `POST /v1/transactions/:id/toggle-check`, Chantier Dupont passe à 17 000 et l'écart à 0 ; aucun mouvement de décembre ni d'un compte non coché n'est proposé ; une lecture en échec ne bloque rien. |
| 5    | Chaque cassure fait échouer au moins une spec ; les commandes listées sont vertes. |
