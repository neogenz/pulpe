---
status: pending
---

# Instruction: Couche D : web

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
        ├── core/asset/net-worth.ts ✏️
        ├── pattern/
        │   ├── asset-picker/
        │   │   ├── asset-picker-field.ts ❌
        │   │   └── asset-picker-field.spec.ts ❌
        │   └── account-picker/
        │       ├── account-picker-field.ts ✏️
        │       ├── account-picker-field.spec.ts ✏️
        │       ├── expense-suggestion.ts ✅
        │       └── expense-suggestion.spec.ts ✅
        └── feature/
            ├── budget/budget-details/budget-line/
            │   ├── create/dialog.ts ✏️
            │   ├── create/dialog.spec.ts ✏️
            │   ├── edit/dialog.ts ✏️
            │   └── edit/dialog.spec.ts ✏️
            └── budget-templates/details/components/
                ├── edit-template-line-dialog.ts ✏️
                └── edit-template-line-dialog.spec.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Specs Vitest avec le jeu d'essai du ticket servi par `injectNetWorthResource` simulé, flag `net_worth` allumé | formulaires ouverts sur novembre | cli |
| Happy path | Nouvelle Dépense, « Compte » Compte courant puis « Aucun » (CA1) | champ « Versée sur » : « Aucun », Crédit auto, groupe « Séparés du budget » avec Chantier Dupont et Compte commun et leur badge ; pas de Livret | browser |
| Happy path | Nouvelle Épargne, puis Revenu origine « Tiré de mon patrimoine » (CA2) | « Versée sur » puis « Tiré de » : Compte courant, Livret, puis le groupe séparé | browser |
| Happy path | Dépense « Versée sur » Compte commun, 1 500, pointée (CA4, CA11) | bloc : « Ton disponible baisse de 1 500 », « 6 000 → 4 500 », « Compte courant : 5 000 → 3 500 », « Compte commun : 4 000 → 5 500 », dans cet ordre | browser |
| Happy path | Épargne 1 500 « Versée sur » Compte commun sans objectif, puis « En faire une Dépense » (CA10) | phrase et bouton sous le champ ; nature Dépense, montant, « Compte » et « Versée sur » gardés | browser |
| Edge case  | « Compte » passé sur Chantier Dupont (CA3) | Dépense : « Dette remboursée » avec Crédit auto seul, Compte commun effacé ; Épargne : champ absent, lien effacé ; Revenu : l'option « Tiré de mon patrimoine » disparaît, l'origine revient à « Revenu habituel » | browser |
| Edge case  | Nature Dépense ↔ Épargne, Dépense « Crédit auto » → Épargne, Épargne « Livret » → Revenu (CA9) | gardé ; « Aucun » ; « Aucun » sans « Tiré de » | browser |
| Edge case  | Modification d'un Revenu tiré de Chantier Dupont (CA3) | ligne « Pris sur · Chantier Dupont » en lecture seule ; « Compte » sans Chantier Dupont ni Compte commun | browser |
| Edge case  | Modification de la Dépense de CA5 après CA14 (Compte commun remis dans le budget) | « Versée sur » montre Compte commun ; un autre choix ne le fait pas revenir dans la liste | browser |
| Edge case  | Dépense « Versée sur » Crédit auto, 400 (CA12) | « Reste dû sur Crédit auto : 12 000 → 11 600 » ; plus aucune aide sous le champ | browser |
| Edge case  | Épargne avec objectif, ou « Versée sur » Livret (CA10) | aucune phrase | browser |
| Teardown   | Fin des specs | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────────┐
│ Nouvelle prévision                        │
│ (1) [Dépense] [Épargne] [Revenu]          │
│ (2) Montant [ 1 500 ]   Nom [ … ]         │
│ (3) Versée sur [ Compte commun        ▾ ] │
│ (4) Si ces 1 500 paient un loyer ou des   │
│     courses, c'est une Dépense.           │
│     [En faire une Dépense]                │
│ (5) Compte [ Compte courant           ▾ ] │
│ (6) Ton disponible baisse de 1 500        │
│     6 000 → 4 500                         │
│     Compte courant : 5 000 → 3 500        │
│     Compte commun : 4 000 → 5 500         │
└──────────────────────────────────────────┘
```

1. Nature, inchangée ; la changer passe par `keptCounterpart`.
2. Montant et nom, inchangés.
3. Compte d'en face : `AccountPickerField` en liste `counterpart`, libellé par `counterpartLabel`, groupes « Ce que j'ai », « Ce que je dois », « Séparés du budget » avec badge ; absent quand la liste est vide.
4. Proposition CA10, seulement pour une Épargne sans objectif versée sur un compte séparé, montant > 0.
5. « Compte », inchangé ; le changer passe par `keptCounterpart`.
6. Bloc d'effet, comptes dans le sens de l'argent (phase 1).

## Tasks to do

### `1)` Le champ d'en face lit la liste partagée (CA1, CA2, CA3, CA12, CA14)

> Un seul composant affiche « Compte » et le compte d'en face, chacun avec sa liste partagée.

1. `account-picker-field.ts` :
   - `list` accepte `'counterpart'` ; nouvelles entrées `kind` (`TransactionKind | null`), `accountId` (le « Compte » du mouvement, liste `counterpart`) et `counterpartId` (liste `account`, origine figée d'un Revenu) ;
   - `groups` (`:161-176`) passe `{ list: 'counterpart', kind, accountId, selectedId: value }` ou `{ list: 'account', selectedId: value, counterpartId }` ;
   - libellé de la liste `counterpart` : `counterpartLabel` → `netWorth.link.ownLabel`, `oweLabel` ou `drawnLabel` ;
   - entrée `testId` (défaut `'account-picker'`) pour `-select`, `-option-<id>`, `-error`, `-hint` ; la liste d'en face prend `'counterpart-picker'`.
2. Retirer `pattern/asset-picker/` (composant et spec) et `assetDirectionForKind` (`core/asset/net-worth.ts:15-21`).
3. Retirer `netWorth.link.oweHint` et `netWorth.link.drawnHint` (`fr.json:1621`, `:1623` et les mêmes clés en `en`, `de`, `it`). En anglais, `netWorth.link.ownLabel` devient « Paid into » (« Saved to » dirait épargne pour une Dépense).
4. `account-picker-field.spec.ts` : CA1, CA2, CA3 (liste vide → rien rendu), CA14 (choix enregistré montré), libellé « Dette remboursée » sans compte séparé `own` actif, `counterpartId`.

### `2)` Le formulaire de création (CA1 à CA3, CA9 à CA11)

> La nouvelle prévision pose son compte d'en face depuis la liste partagée.

1. `create/dialog.ts:281-287` et `:332-339` : `<pulpe-account-picker-field list="counterpart" [kind] [accountId]="model().accountId" testId="counterpart-picker" (valueChanged)="setAssetLink($event)">` pour Épargne et Dépense, et pour Revenu dans l'origine `asset`.
2. `isAssetOriginOffered` (`:636-643`) : vrai si la liste `counterpart` du Revenu pour le « Compte » courant n'est pas vide ; quand elle le devient, l'origine `asset` revient à `regular` (`setIncomeOrigin`, `:852-860`).
3. `setAccount(accountId)` remplace la mise à jour directe du « Compte » (`:350`) : pose `accountId`, puis `assetId = keptCounterpart(...)` avec `stored = null`.
4. `onKindChange` (`:842-849`) reçoit la nature d'avant et pose `assetId = keptCounterpart(...)` après `setIncomeOrigin('regular')`, qui efface `assetId`.
5. Retirer `assetDirection` (`:628-630`) ; `#netWorth` (`:633-635`) sert la liste et la proposition CA10.
6. `dialog.spec.ts` : remplacer les cas `pulpe-asset-picker-field` (`:425-451`, `:1070-1104`) par CA1, CA2, CA3, CA9 et l'ordre du bloc CA11.

### `3)` Le formulaire de modification (CA3, CA9, CA12, CA14)

> Une prévision enregistrée montre son compte d'en face, même hors liste, et garde l'origine figée d'un Revenu.

1. `edit/dialog.ts:184-190` : même champ `counterpart` pour Épargne et Dépense ; `selectedId` = valeur courante.
2. Revenu « Tiré de » enregistré : la ligne « Pris sur » (`:213-230`) reste ; le « Compte » (`:191-195`) reçoit `[counterpartId]="model().assetId"`.
3. `onKindChange` (`:381-387`) et le changement de « Compte » passent par `keptCounterpart` avec `stored` = la prévision ouverte ; l'envoi (`:430`) ne change pas.
4. Retirer `assetDirection` (`:358-360`).
5. `dialog.spec.ts` : CA3 (Revenu figé), CA9, CA14 ; remplacer les cas `pulpe-asset-picker-field` (`:319`, `:458`, `:483`).

### `4)` La ligne de modèle (CA5, CA9, CA14)

> Une ligne de modèle pose son compte d'en face comme une prévision, sans « Tiré de ».

1. `edit-template-line-dialog.ts:182-188` : champ `counterpart` pour Épargne et Dépense ; un Revenu n'en a pas (`:339-341`, inchangé).
2. `onKindChange` (`:344-346`) et le changement de « Compte » (`:189-193`) passent par `keptCounterpart`, `stored` = la ligne ouverte ou `null` à la création.
3. `edit-template-line-dialog.spec.ts:544` : CA5 (Dépense « Versée sur » Compte commun), CA9, CA14.

### `5)` La proposition « En faire une Dépense » (CA10)

> Une Épargne versée sur un compte séparé, sans objectif, propose de devenir une Dépense.

1. `pattern/account-picker/expense-suggestion.ts` : entrées `kind`, `savingsGoalId`, `amount`, `counterpartId` ; se montre si Épargne, sans objectif, montant > 0 et compte d'en face séparé (lu dans `injectNetWorthResource`) ; texte `netWorth.link.expenseSuggestion` (« Si ces 1 500 paient un loyer ou des courses, c'est une Dépense. », le montant passé en paramètre `amount` et formaté comme le bloc d'effet) et bouton `netWorth.link.makeExpense` (« En faire une Dépense ») qui émet `convert`.
2. Placée sous le champ d'en face dans les trois formulaires ; `convert` passe par le gestionnaire de changement de nature (Dépense).
3. Clés en fr/en/de/it ; `expense-suggestion.spec.ts` : montrée, cachée avec objectif, cachée sur Livret, montant 0.

### `6)` Preuves de la couche

> Le web passe ses contrôles et chaque règle nouvelle a vu son test rouge.

1. Casser une fois puis rétablir : le passage de `kind`/`accountId` à la liste ; l'appel à `keptCounterpart` dans `onKindChange` ; la condition « sans objectif ».
2. `cd frontend && pnpm exec ng test --include 'src/app/pattern/account-picker/**' --include 'src/app/feature/budget/budget-details/budget-line/**' --include 'src/app/feature/budget-templates/details/components/**'`.
3. `cd frontend && pnpm exec ng build` ; `pnpm quality` et `pnpm test:lexicon` à la racine.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Le champ d'en face montre les listes de CA1 et CA2 avec leurs groupes, badges et libellés, rien quand la liste est vide, et Compte commun enregistré en CA14 ; les aides de dette et de retrait n'existent plus dans aucune langue. |
| 2    | En création, CA1 à CA3, CA9 et CA11 se voient comme le ticket les décrit, et l'origine « Tiré de mon patrimoine » disparaît sur un « Compte » séparé. |
| 3    | En modification, le Revenu figé garde « Pris sur » et son « Compte » n'offre plus de compte séparé ; CA9 et CA14 tiennent. |
| 4    | Une ligne de modèle pose et garde « Versée sur » Compte commun en Dépense ; un Revenu n'a pas de champ d'en face. |
| 5    | La proposition CA10 apparaît, change la nature en gardant montant, « Compte » et compte d'en face, et ne s'affiche ni avec un objectif ni sur Livret. |
| 6    | Chaque cassure fait échouer une spec ; les specs ciblées, `ng build`, `pnpm quality` et `pnpm test:lexicon` sont verts. |
