---
status: pending
---

# Instruction: PUL-391 android : champ du compte séparé, « Modifier » d'un compte qui porte, comparaison (coche d'office, alerte, mois précédents)

## Architecture projection

```txt
.
└── android/src/
    ├── core/
    │   ├── api/endpoints.ts ✏️
    │   └── i18n/catalogs/
    │       ├── fr.json ✏️
    │       ├── en.json ✏️
    │       ├── de.json ✏️
    │       └── it.json ✏️
    └── features/
        ├── budgets/
        │   ├── budget-api.ts ✏️
        │   └── budget-api.spec.ts ✏️
        ├── net-worth/
        │   ├── asset-form-draft.ts ✏️
        │   ├── asset-form-draft.spec.ts ✏️
        │   └── components/
        │       ├── asset-form-sheet.tsx ✏️
        │       └── asset-form-sheet.spec.tsx ✏️
        └── current-month/
            ├── reconcile-linked-accounts.ts ✏️
            ├── reconciliation.ts ✏️
            ├── reconciliation.spec.ts ✏️
            └── components/
                ├── reconcile-accounts-sheet.tsx ✏️
                ├── reconcile-accounts-sheet.spec.tsx ✏️
                ├── reconcile-compare-step.tsx ✏️
                └── reconcile-compare-step.spec.tsx ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jest + Testing Library, `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth`, jeu d'essai de la phase 3, 12 novembre | feuilles prêtes | cli |
| Happy path | Feuille de Chantier Dupont, « Son argent est sur » → Compte pro, enregistrer | `PATCH { holdingAccountId }` seul | cli |
| Happy path | Feuille de Compte pro qui porte Chantier Dupont | « À la banque » 25 000, « Dont Chantier Dupont −20 000 », « Pour ton budget 5 000 » ; 26 000 → photo 6 000 | cli |
| Happy path | Comparaison avec la ligne Compte pro, 25 000 | Chantier Dupont coché à l'ouverture, aucun écart | cli |
| Happy path | Sans lien, 25 000 (décision C) | « Chantier Dupont vaut 20 000 : son argent est sur ce compte ? » ; « Oui, le retirer » → écart 0 | cli |
| Happy path | « Carreleur » 3 000 d'octobre, Chantier coché, 22 000 (décision D) | « Carreleur, octobre » (mois par `formatMonthName`) ; pointé par `toggleCheck({ source: 'transaction', sourceId })`, valeurs relues, écart 0 | cli |
| Edge case  | Champ sur un compte du budget, une dette, flag éteint, création (reçu en phase 10) ; lien inchangé ; « Aucun » ; réglage repassé à oui | absent ; rien envoyé ; `null` ; lien non envoyé | cli |
| Edge case  | Compte pro intact ; 15 000 | rien enregistré ; photo −5 000 | cli |
| Edge case  | Ligne retirée, ligne ajoutée sur Compte pro, brouillon restauré avec Chantier décoché | décoché ; recoché ; reste décoché | cli |
| Edge case  | Deux lignes de solde ; écart 0 ; Chantier déjà coché | « … sur un de ces comptes ? » ; aucune alerte ; aucune alerte | cli |
| Edge case  | Octobre 2025 ; mois suivant ; lecture en échec ; aucun compte séparé | « Carreleur, octobre 2025 » ; jamais ; aucune ligne, rien bloqué ; aucune lecture | cli |
| Edge case  | Émulateur Android contre l'API locale (`adb reverse tcp:3000 tcp:3000`) : les trois scénarios principaux | mêmes chiffres à l'écran | browser |
| Teardown   | Fin des specs | rien à remettre (`android/.env` jamais réécrit) | cli |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ Modifier Chantier Dupont              │
│ (1) Compter dans mon budget  ( off )  │
│ (2) Son argent est sur [Compte pro ▾] │
│     Le compte du budget où cet argent │
│     se trouve à la banque.            │
└──────────────────────────────────────┘
┌──────────────────────────────────────┐
│ Modifier Compte pro                   │
│ (3) À la banque        [ 25 000 CHF ] │
│ (4) Dont Chantier Dupont     −20 000  │
│     Pour ton budget            5 000  │
└──────────────────────────────────────┘
┌──────────────────────────────────────┐
│ Comparer · étape 2                    │
│ (5) Compte commun vaut 3 000 : son    │
│     argent est sur ce compte ?        │
│     [ Oui, le retirer ]               │
│ (6) Carreleur, octobre  −3 000 [ ✓ ]  │
└──────────────────────────────────────┘
```

1. Réglage existant de la feuille.
2. `AccountField` avec les choix `holdingAccount`, « Aucun » en premier, et son aide.
3. Champ valeur existant, titre « À la banque » quand le compte porte un compte séparé actif.
4. Lignes en lecture, mêmes clés que la comparaison (`home.reconcile.compare.deduction`, `forBudget`).
5. Alerte C sous l'écart, avec son bouton.
6. Proposition existante, libellé « {nom}, {mois} » pour un mois précédent.

## Tasks to do

### `1)` « Son argent est sur » dans la feuille d'un compte séparé

> Le lien se pose et se change là où le compte se dit séparé.

1. `asset-form-draft.ts` : `holdingAccountId: string | null` lu de l'actif ; `assetEdit` (`:193-207`) envoie `holdingAccountId` quand il diffère de `original.holdingAccountId ?? null` et que `countsInBudget` est faux.
2. `asset-form-sheet.tsx` : sous le réglage, en modification, flag allumé, `own`, réglage sur non : `AccountField` (`testID="holding-account"`, `label={t('netWorth.form.holdingAccount')}`, `choices` = `accountChoices(assets, { list: 'holdingAccount', accountId: original.id, currency, selectedId: original.holdingAccountId })`) et son aide, comme `funded-from` (`:427-434`).
3. Clés `netWorth.form.holdingAccount` et `netWorth.form.holdingAccountHint` dans les quatre catalogues.

### `2)` « Modifier » d'un compte qui porte de l'argent séparé

> Je tape ce que la banque affiche ; Pulpe retire ce qui est aux comptes séparés et garde le reste.

1. `asset-form-draft.ts` : brouillon initial d'un compte qui porte (`accountsHeldOn(assets, [id])` non vide) prérempli par `bankBalance` (valeur absolue et découvert) ; `assetEdit(draft, original, held)` enregistre `bankBreakdown(…).forBudget` seulement s'il diffère de `latestValue`, tant que `countsInBudget` reste vrai (repassé à faux dans la même modification, la valeur tapée est enregistrée entière).
2. `asset-form-sheet.tsx` : titre du champ `home.reconcile.compare.atBank`, une ligne `home.reconcile.compare.deduction` par compte porté avec `−valeur`, puis `home.reconcile.compare.forBudget`.

### `3)` La comparaison coche d'office et signale l'écart égal à un compte

> Les comptes séparés liés aux lignes de solde partent cochés, et un écart qui vaut exactement un compte séparé non coché le dit.

1. `reconcile-accounts-sheet.tsx` : à l'ouverture sans brouillon, `setChosenIds` (`:237`) reçoit `accountsHeldOn(separated, ids des lignes 'asset')` ; ajout, retrait ou changement de compte d'une ligne ajoute ou retire ce que ce compte porte ; un brouillon (`reconcile-draft.ts`) garde son choix.
2. `reconciliation.ts` `buildComparison` (`:112`) : `gapMatches` par `gapMatchingAccounts` ; `reconcile-compare-step.tsx` : bloc sous l'écart, `home.reconcile.compare.gapMatchesOne` ou `gapMatchesMany`, bouton `gapMatchesTake` qui ajoute l'id puis relit les valeurs (`reread`).
3. Clés dans les quatre catalogues.

### `4)` Les mouvements non pointés des mois précédents

> Sous chaque compte séparé coché, ce qui reste à pointer d'avant est proposé avec son mois.

1. `endpoints.ts` : `budgetEarlierSeparated: (id) => \`/budgets/${id}/earlier-separated-movements\`` à côté de `budgetDetails` (`:23`) ; `budget-api.ts` : `fetchEarlierSeparatedMovements(budgetId)` lu par `earlierSeparatedMovementsResponseSchema` ; spec.
2. `reconcile-linked-accounts.ts` : `useEarlierSeparatedMovements(budgetId, enabled)` (React Query, activé quand la feuille est ouverte et que « Choisir » propose un compte, une erreur rend une liste vide).
3. `reconciliation.ts` : les sections d'avant rejoignent les candidats séparés ; `SuggestionRow` (`:71`) gagne le mois ; libellé `home.reconcile.compare.earlierRow` avec `formatMonthName` (`core/ui/date-format.ts:30-40`), année ajoutée si elle diffère du mois comparé ; clé `earlierRow` dans les quatre catalogues.
4. `reconcile-accounts-sheet.tsx` `check` (`:466-480`) : une ligne d'avant passe par `toggleCheck` (`features/budgets/toggle-check-api.ts`), sort de la liste locale, puis la requête des mois précédents et les valeurs sont relues ; une ligne du mois garde `useToggleCheck`.

### `5)` Preuves de la couche

> Chaque comportement nouveau a vu son test rouge une fois.

1. Specs : `asset-form-draft.spec.ts` (lien, préremplissage, 26 000 → 6 000, 15 000 → −5 000, intact), `asset-form-sheet.spec.tsx` (champ visible ou absent, lignes), `reconciliation.spec.ts` (alerte, libellés), `reconcile-compare-step.spec.tsx` (bloc et bouton, deux formulations), `reconcile-accounts-sheet.spec.tsx` (amorce, ajout, retrait, brouillon, pointage d'avant, échec silencieux), `budget-api.spec.ts`.
2. Casser une fois puis rétablir : l'amorce ; le retrait ; la condition `held` ; la soustraction ; l'égalité ; le routage du pointage d'avant.
3. `pnpm --dir android test -- src/features/net-worth src/features/current-month src/features/budgets` (`quality` ne lance que tsc, lint et prettier, `android/package.json:21`) ; `pnpm --dir android quality` ; `pnpm test:lexicon` à la racine.
4. Émulateur : `android/.env` existant gardé, en vérifiant seulement que `EXPO_PUBLIC_DEV_FEATURE_FLAGS` contient `net_worth`, les trois scénarios vus à l'écran, ou notés « non pilotés » avec leurs specs comme preuve.
5. Commit `PUL-391 feat(android): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | La feuille de Chantier Dupont propose « Son argent est sur » avec « Aucun », Compte pro et Revolut ; Compte pro envoie `holdingAccountId` seul, « Aucun » envoie `null` ; le champ est absent sur Compte pro, une dette et flag éteint ; la création le reçoit en phase 10. |
| 2    | Compte pro qui porte Chantier Dupont s'ouvre sur « À la banque » 25 000, « Dont Chantier Dupont −20 000 », « Pour ton budget 5 000 » ; 26 000 enregistre 6 000, 15 000 enregistre −5 000, intact n'enregistre rien. |
| 3    | Avec la ligne Compte pro et 25 000, Chantier Dupont est coché et l'écart est nul ; décoché, l'alerte dit « Chantier Dupont vaut 20 000 : son argent est sur ce compte ? » et « Oui, le retirer » ramène l'écart à 0 ; retirer la ligne décoche Chantier ; un brouillon garde son choix. |
| 4    | « Carreleur, octobre » est proposé avec 22 000 ; le pointer passe Chantier Dupont à 17 000 et l'écart à 0 ; rien d'un mois à venir ni d'un compte non coché ; une lecture en échec ne bloque rien. |
| 5    | Chaque cassure fait échouer au moins une spec ; les specs Jest touchées, `pnpm --dir android quality` et `pnpm test:lexicon` sont verts ; les scénarios sont vus sur l'émulateur ou notés « non pilotés ». |
