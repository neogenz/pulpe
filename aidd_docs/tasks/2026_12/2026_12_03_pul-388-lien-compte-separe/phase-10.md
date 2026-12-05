---
status: pending
---

# Instruction: PUL-393 android : « Son argent est sur » et la question « Cet argent compte-t-il déjà dans ton budget ? » à la création

## Architecture projection

```txt
.
└── android/src/
    ├── core/i18n/catalogs/
    │   ├── fr.json ✏️
    │   ├── en.json ✏️
    │   ├── de.json ✏️
    │   └── it.json ✏️
    └── features/net-worth/
        ├── asset-form-draft.ts ✏️
        ├── asset-form-draft.spec.ts ✏️
        ├── net-worth-queries.ts ✏️
        ├── net-worth-queries.spec.tsx ✏️
        └── components/
            ├── asset-form-sheet.tsx ✏️
            └── asset-form-sheet.spec.tsx ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jest + Testing Library, flag `net_worth`, devise CHF, Compte courant (budget, 5 000), Compte pro (budget, 5 000), Revolut (budget, 200), Livret EUR (budget) | feuille de création prête | cli |
| Happy path | Chantier Dupont, 20 000, séparé, sans origine, « Son argent est sur » → Compte pro, « Ajouter » (Maya) | `createAsset` reçoit `holdingAccountId` Compte pro, sans `fundedFromAssetId` ni `fundedFromBudget` | cli |
| Happy path | Chantier Martin, séparé, 3 000, origine Compte courant | question avec « Oui » et « Non », aucune cochée ; « Je le note en Dépense ce mois-ci : ton disponible baisse de 3 000. » et « Ton disponible ne bouge pas » ; « Ajouter » désactivé ; `holding-account` prérempli Compte courant | cli |
| Happy path | « Oui », « Ajouter » | `createAsset` reçoit `fundedFromBudget: true` et `holdingAccountId` Compte courant ; `budgetKeys.all` invalidé | cli |
| Happy path | « Non », « Ajouter » | `fundedFromBudget: false` ; budget non invalidé | cli |
| Edge case  | « Son argent est sur » changé en Compte pro après l'origine | `holdingAccountId` Compte pro | cli |
| Edge case  | Après « Oui », origine changée en Revolut ; puis origine vidée | réponse effacée, « Ajouter » désactivé, lien Revolut ; question absente, lien reste Revolut, « Ajouter » actif | cli |
| Edge case  | EUR avec origine Livret EUR ; dette ; « Compter dans mon budget du mois » sur oui ; modification | question absente ; ni question ni champ de création ; idem ; seul le champ de la phase 5 | cli |
| Edge case  | Montant 3 500 avec « Oui » | « … baisse de 3 500. » | cli |
| Edge case  | Émulateur contre l'API locale : Chantier Martin « Oui », puis l'Accueil ; Chantier Dupont sur Compte pro | Dépense « Chantier Martin » 3 000 pointée, disponible baissé de 3 000 ; Chantier Dupont porte Compte pro à la réouverture | browser |
| Teardown   | Fin des specs | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ Nouvel élément                        │
│ (1) Nom · Type · 3 000 · séparé       │
│ (2) Cet argent est sur un de tes      │
│     comptes ?  [ Compte courant ▾ ]   │
│     Compte courant passera de 5 000   │
│     à 2 000                           │
│ (3) Cet argent compte-t-il déjà dans  │
│     ton budget ?                      │
│     ○ Oui                             │
│       Je le note en Dépense ce mois-  │
│       ci : ton disponible baisse de   │
│       3 000.                          │
│     ○ Non                             │
│       Ton disponible ne bouge pas     │
│ (4) Son argent est sur                │
│     [ Compte courant ▾ ]              │
│ (5)                        [ Ajouter ]│
└──────────────────────────────────────┘
```

1. Champs existants de la création.
2. `AccountField` `funded-from` existant et sa phrase.
3. Question nouvelle, `RadioButton.Group` sans valeur au départ (modèle `app/(main)/budget/create.tsx:199-210`), ligne d'effet sous chaque réponse, seulement quand `offersBudgetFunding` est vrai.
4. `AccountField` `holding-account` de la phase 5, aussi en création, prérempli par l'origine.
5. « Ajouter » (`netWorth.form.create`), désactivé tant que (3) attend une réponse.

## Tasks to do

### `1)` « Son argent est sur » à la création

> Je dis où est l'argent d'un compte séparé dès que je le crée ; s'il vient d'un compte du budget, ce compte est proposé d'office.

1. `asset-form-draft.ts` : `withFundingSource(draft, fundedFromAssetId)` pose l'origine, pose `holdingAccountId` sur elle quand elle n'est pas `null` et remet `fundedFromBudget` à `null` ; `assetCreatePayload` (`:159-170`) porte `holdingAccountId` quand il est posé, le compte `own` et séparé, et `isAccountOffered(accounts, { list: 'holdingAccount', currency }, id)` le propose.
2. `asset-form-sheet.tsx` : l'`AccountField` `holding-account` de la phase 5 s'affiche aussi en création (flag allumé, `own`, réglage sur non), après la question B, `choices` = `accountChoices(assets, { list: 'holdingAccount', currency: draft.currency })` ; `funded-from` (`:427-434`) passe par `withFundingSource`.

### `2)` La question B sans réponse par défaut

> Je choisis moi-même si cet argent comptait déjà dans mon budget, en lisant ce que fait chaque réponse.

1. `asset-form-draft.ts` : `fundedFromBudget: boolean | null`, `null` dans `emptyAssetDraft` (`:38-49`) et `assetDraftFrom` (`:51-62`) ; `needsBudgetFundingAnswer(accounts, draft, baseCurrency)` ; `assetCreatePayload` porte `fundedFromBudget` (vrai ou faux) seulement quand `offersBudgetFunding` est vrai.
2. `asset-form-sheet.tsx` : sous la phrase de `funded-from` (`:436-445`), libellé, `RadioButton.Group` (`value={answer ?? ''}`, `testID="funded-from-budget"`) avec « Oui » puis « Non » et la ligne d'effet sous chacun (`labelMedium`, `onSurfaceVariant`, comme la phrase existante) ; `isSubmittable` (`:131`) faux tant que `needsBudgetFundingAnswer`.
3. Clés `netWorth.form.fundedFromBudget`, `fundedFromBudgetYes`, `fundedFromBudgetNo`, `fundedFromBudgetYesEffect` (`%{amount}`) dans les quatre catalogues (textes de `planner-notes.md`) ; la ligne de « Non » reprend `budgets.impact.neutral`.

### `3)` Le budget relu après « Oui »

> La Dépense notée apparaît dans le mois sans recharger.

1. `net-worth-queries.ts` `useCreateAsset` (`:106-108`) : après une création avec `fundedFromBudget: true`, `invalidateBudgetReads()` (`:114-119`).

### `4)` Preuves de la couche

> Chaque comportement nouveau a vu son test rouge une fois.

1. Specs : `asset-form-draft.spec.ts` (`withFundingSource`, champs envoyés ou non, `needsBudgetFundingAnswer`), `asset-form-sheet.spec.tsx` (chaque ligne de la Test Scope, aucune réponse cochée, « Ajouter » désactivé puis actif, phrases 3 000 et 3 500), `net-worth-queries.spec.tsx` (invalidation seulement avec « Oui »).
2. Casser une fois puis rétablir : la condition d'affichage ; une réponse cochée d'office ; le blocage de « Ajouter » ; l'effacement au changement d'origine ; le préremplissage ; l'invalidation.
3. `pnpm --dir android test -- src/features/net-worth` ; `pnpm --dir android quality` ; `pnpm test:lexicon` à la racine.
4. Émulateur : les deux créations vues, ou notées « non pilotées » avec les specs comme preuve.
5. Commit `PUL-393 feat(android): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chantier Dupont créé séparé à 20 000 sans origine avec « Son argent est sur » Compte pro envoie `holdingAccountId` Compte pro ; Chantier Martin 3 000 depuis Compte courant préremplit Compte courant, changé en Compte pro il envoie Compte pro ; le champ est absent pour une dette et un compte compté dans le budget. |
| 2    | Chantier Martin 3 000 depuis Compte courant montre la question sans réponse cochée, « Je le note en Dépense ce mois-ci : ton disponible baisse de 3 000. » sous « Oui », « Ton disponible ne bouge pas » sous « Non », et « Ajouter » désactivé ; « Oui » envoie `fundedFromBudget: true`, « Non » `false` ; changer d'origine efface la réponse ; la question est absente sans origine, en EUR et en modification. |
| 3    | Après une création « Oui », les budgets sont relus et l'Accueil montre la Dépense 3 000 pointée et le disponible baissé de 3 000 ; après « Non », rien n'est relu. |
| 4    | Chaque cassure fait échouer au moins une spec ; les commandes listées sont vertes. |
