---
status: pending
---

# Instruction: Couche F : Android

## Architecture projection

```txt
.
└── android/src/
    ├── core/i18n/catalogs/
    │   ├── fr.json ✏️
    │   ├── en.json ✏️
    │   ├── de.json ✏️
    │   └── it.json ✏️
    └── features/
        ├── net-worth/
        │   ├── account-link.ts ✏️
        │   ├── account-link.spec.ts ✏️
        │   ├── use-account-selection.ts ✏️
        │   └── components/
        │       ├── account-field.tsx ✏️
        │       ├── account-field.spec.tsx ✏️
        │       ├── expense-suggestion.tsx ✅
        │       └── expense-suggestion.spec.tsx ✅
        ├── budget-details/
        │   ├── budget-line-draft.ts ✏️
        │   ├── budget-line-draft.spec.ts ✏️
        │   └── components/
        │       ├── budget-line-sheet.tsx ✏️
        │       └── budget-line-sheet.spec.tsx ✏️
        └── templates/components/
            ├── template-line-sheet.tsx ✏️
            └── template-line-sheet.spec.tsx ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Specs Jest (`cd android`) avec le jeu d'essai du ticket dans `useNetWorth` simulé, flag `net_worth` allumé | formulaires rendus | cli |
| Happy path | Nouvelle Dépense sur Compte courant, ouvrir le champ d'en face (CA1, CA13) | titre « Versée sur » ; « Aucun », Crédit auto, puis « Séparés du budget » avec Chantier Dupont et Compte commun et leur pastille ; pas de Livret | cli |
| Happy path | Épargne « Versée sur » Compte commun ; Revenu « Tiré de » Chantier Dupont (CA2, CA13) | listes et titres du web et d'iOS ; le corps de création porte `assetId` | cli |
| Happy path | Dépense 1 500 « Versée sur » Compte commun (CA4, CA11) | `ImpactBlock` : disponible 6 000 → 4 500, Compte courant 5 000 → 3 500, puis Compte commun 4 000 → 5 500 | cli |
| Happy path | Ligne de modèle Dépense « Versée sur » Compte commun (CA5) | création et propagation portent `assetId` | cli |
| Happy path | Épargne 1 500 « Versée sur » Compte commun, « En faire une Dépense » (CA10) | phrase et bouton ; nature Dépense, montant, « Compte » et lien gardés | cli |
| Edge case  | « Compte » passé sur Chantier Dupont (CA3) | Dépense : « Dette remboursée », Compte commun effacé ; Épargne et Revenu : champ absent, lien effacé | cli |
| Edge case  | Dépense « Versée sur » Compte commun passée en Épargne, puis Épargne « Livret » passée en Revenu (CA9) | `PATCH` avec `kind` et `assetId` gardé ; puis `assetId: null` | cli |
| Edge case  | Modification d'un Revenu tiré de Chantier Dupont (CA3, CA13) | « Pris sur · Chantier Dupont » en lecture seule, comme le web et iOS ; « Compte » sans compte séparé ; aucun `assetId` envoyé | cli |
| Edge case  | Modification de la Dépense de CA5 après CA14, montant seul | champ sur Compte commun ; `PATCH` sans `assetId` | cli |
| Edge case  | Nouvelle Épargne, « Compte » prérempli Compte courant, puis « Versée sur » Compte courant (PUL-378 CA45) | « Compte » revient à « Aucun », sans message ; choisi à la main, il reste avec le message CA25 | cli |
| Edge case  | Imprévu (`transaction-sheet.tsx`) | aucun champ d'en face | cli |
| Teardown   | Fin des specs | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────────┐
│ Nouvelle prévision                        │
│ (1) [Dépense] [Épargne] [Revenu]          │
│ (2) Montant [ 1 500 ]                     │
│ (3) Nom [ Ma part du compte commun ]      │
│ (4) Compte      [ Compte courant      ▾ ] │
│ (5) Versée sur  [ Compte commun       ▾ ] │
│ (6) Si ces 1 500 paient un loyer ou des   │
│     courses, c'est une Dépense.           │
│     [En faire une Dépense]                │
│ (7) Ton disponible baisse de 1 500        │
│     6 000 → 4 500                         │
│     Compte courant : 5 000 → 3 500        │
│     Compte commun : 4 000 → 5 500         │
└──────────────────────────────────────────┘
```

1. Nature ; la changer passe par `keptCounterpart`.
2. Montant.
3. Nom.
4. « Compte », inchangé ; le changer passe par `keptCounterpart`.
5. Compte d'en face : `AccountField` avec la liste `counterpart`, titre par `counterpartLabel`, liste en feuille comme « Compte » ; absent quand la liste est vide. En modification d'un Revenu, ligne « Pris sur · {nom} » en lecture seule.
6. Proposition CA10.
7. Bloc d'effet, comptes dans le sens de l'argent (phase 1).

## Tasks to do

### `1)` Le champ d'en face réutilise `AccountField` (CA1, CA2, CA12, CA13)

> Android affiche la liste d'en face avec le composant de « Compte ».

1. `account-field.tsx:14-41` : props `label` (défaut `t("netWorth.account.label")`) et `testID` (défaut `"account-field"`) ; le titre de la feuille suit `label`.
2. `use-account-selection.ts` :
   - `useAccountChoices(current, counterpartId)` passe `{ list: "account", selectedId: current, counterpartId }` ; `useAccountSelection(initial, isCreating, counterpartId)` le relaie ;
   - `useCounterpartChoices(kind, accountId, selected)` rend `choices` (`{ list: "counterpart", kind, accountId, selectedId: selected }`), `label` (`counterpartLabel` → `netWorth.link.ownLabel`, `oweLabel`, `drawnLabel`) et `isOffered` (flag allumé et liste non vide).
3. Catalogues fr/en/de/it, mêmes clés et traductions que le web : `netWorth.link.ownLabel` (« Versée sur »), `oweLabel` (« Dette remboursée »), `drawnLabel` (« Tiré de »), `drawnFrom` (« Pris sur », la ligne en lecture seule d'un Revenu, comme `edit/dialog.ts:228` et `EditBudgetLineSheet.swift:424`), `expenseSuggestion`, `makeExpense`.
4. `account-field.spec.tsx` : `label` et `testID` rendus.

### `2)` Le brouillon porte le compte d'en face (CA9, CA13, CA14)

> Une prévision créée ou modifiée envoie son compte d'en face comme le web et iOS.

1. `budget-line-draft.ts` : `assetId: string | null` dans `BudgetLineDraft`, `emptyBudgetLineDraft` (`null`) et `budgetLineDraftFrom` (`line.assetId`).
2. `buildBudgetLineCreate` : `assetId` posé seulement quand il n'est pas `null` (une app flag éteint garde le corps d'aujourd'hui).
3. `buildBudgetLineUpdate` : `assetId` envoyé s'il a changé ou si la nature a changé ; rien pour un Revenu resté Revenu (origine figée).
4. `budget-line-draft.spec.ts` : création avec et sans lien ; changement de nature qui garde, qui efface ; montant seul sans `assetId`.

### `3)` Le formulaire de prévision (CA1 à CA4, CA9, CA11, CA13, CA14)

> La prévision pose, montre et change son compte d'en face ; un imprévu n'en a pas.

1. `budget-line-sheet.tsx:111-113` : `link` devient `draft.assetId` ; `useAccountSelection` reçoit `counterpartId` = `line.assetId` tant que la ligne reste un Revenu enregistré avec un lien.
2. Champ d'en face sous `AccountField` (`:323-330`) : Épargne et Dépense ; Revenu en création ; Revenu en modification avec lien : ligne « Pris sur · {nom} » en lecture seule ; aucun champ pour un retrait d'objectif (`isPlannedWithdrawal`).
3. Changement de nature (`change({ kind })`) et de « Compte » (`account.setAccount`) : `assetId = keptCounterpart(...)` avec `stored` = la ligne ouverte ou `null`.
4. Effet (`:148-169`) : `assetId: draft.assetId`.
5. En création, un compte d'en face posé sur le « Compte » prérempli par le compte par défaut remet le « Compte » sur « Aucun » (PUL-378 CA45, comme web `setAssetLink` `create/dialog.ts:656-665` et iOS `AccountLink.afterLinkChange`) : `accountAfterLinkChange(account, link, defaultId)` dans `account-link.ts`, testé dans `account-link.spec.ts` ; un « Compte » choisi à la main reste, avec le message CA25.
6. Lissage (`:203-220`) : le corps porte `assetId` quand il n'est pas `null`, comme web et iOS.
7. `budget-line-sheet.spec.tsx` : CA1, CA3, CA9, CA11 (ordre du bloc), CA13 (Revenu figé), CA14, CA45.

### `4)` Le formulaire de ligne de modèle (CA5, CA9, CA14)

> Une ligne de modèle pose son compte d'en face pour l'Épargne et la Dépense.

1. `template-line-sheet.tsx:107-119` : état `assetId` (`line.assetId`), `link` le lit ; champ d'en face pour Épargne et Dépense seulement.
2. Changement de nature et de « Compte » par `keptCounterpart` ; en création, la même règle CA45 que la prévision.
3. Création (`:181+`), modification et propagation (`bulk`) portent `assetId` quand il a changé, ou à chaque changement de nature.
4. `template-line-sheet.spec.tsx` : CA5, CA9, CA14.

### `5)` La proposition « En faire une Dépense » (CA10)

> Une Épargne versée sur un compte séparé, sans objectif, propose de devenir une Dépense.

1. `net-worth/components/expense-suggestion.tsx` : props `kind`, `savingsGoalId`, `amount`, `counterpartId`, `onConvert` ; même condition que le web ; texte `netWorth.link.expenseSuggestion` (montant formaté comme `ImpactBlock`) et bouton `netWorth.link.makeExpense`.
2. Placée sous le champ d'en face dans les deux formulaires ; dans `budget-line-sheet.tsx`, l'objectif est `line?.savingsGoalId ?? null` (le formulaire n'a pas de sélecteur d'objectif).
3. `expense-suggestion.spec.tsx` : montrée, cachée avec objectif, sur Livret, montant 0.

### `6)` Preuves de la couche

> Android passe ses contrôles et chaque règle nouvelle a vu son test rouge.

1. Casser une fois puis rétablir : `assetId` sur changement de nature dans `buildBudgetLineUpdate` ; le champ caché quand la liste est vide ; la condition « sans objectif ».
2. `cd android && npx jest --runInBand --coverage=false src/features/net-worth src/features/budget-details src/features/templates`.
3. `cd android && pnpm quality` ; `pnpm test:lexicon` à la racine.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Le champ d'en face montre les listes et titres de CA1 et CA2 dans la feuille de « Compte », avec groupes et pastilles. |
| 2    | La création porte `assetId` quand il est posé ; une modification l'envoie s'il change ou si la nature change, jamais pour un Revenu resté Revenu ni pour un montant seul. |
| 3    | CA1 à CA4, CA9, CA11, CA13 et CA14 se voient dans le formulaire de prévision, le Revenu figé avec « Pris sur » comme le web et iOS, et le « Compte » prérempli cède sa place au compte d'en face (CA45) ; le formulaire d'imprévu n'a pas de champ d'en face. |
| 4    | Une ligne de modèle Dépense « Versée sur » Compte commun se crée, se propage et garde son lien. |
| 5    | La proposition CA10 apparaît, change la nature en gardant montant, « Compte » et lien, et ne s'affiche ni avec un objectif ni sur Livret. |
| 6    | Chaque cassure fait échouer une spec ; Jest ciblé, `pnpm quality` (android) et `pnpm test:lexicon` sont verts. |
