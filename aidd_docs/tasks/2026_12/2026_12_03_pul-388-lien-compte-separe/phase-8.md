---
status: pending
---

# Instruction: PUL-393 frontend : « Son argent est sur » et la question « Cet argent compte-t-il déjà dans ton budget ? » à la création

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
        ├── core/asset/
        │   ├── asset-api.ts ✏️
        │   └── asset-api.spec.ts ✏️
        └── feature/net-worth/components/
            ├── asset-form-dialog.ts ✏️
            ├── asset-form-dialog.spec.ts ✏️
            ├── asset-form-dialog.schema.ts ✏️
            └── asset-form-dialog.schema.spec.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Specs Vitest, flag `net_worth` allumé, devise CHF ; Compte courant (budget, 5 000), Compte pro (budget, 5 000), Revolut (budget, 200), Livret EUR (budget) ; disponible 6 000 | dialogue de création prêt | cli |
| Happy path | Nouveau compte Chantier Dupont, 20 000, « Compter dans mon budget du mois » sur non, « Cet argent est sur un de tes comptes ? » laissé vide, « Son argent est sur » → Compte pro, « Ajouter » (Maya) | `POST /v1/assets` avec `holdingAccountId` Compte pro, sans `fundedFromAssetId` ni `fundedFromBudget` | browser |
| Happy path | Nouveau compte Chantier Martin, 3 000, séparé, origine Compte courant | « Compte courant passera de 5 000 à 2 000 » ; question « Cet argent compte-t-il déjà dans ton budget ? » avec « Oui » et « Non », aucune cochée ; sous « Oui » « Je le note en Dépense ce mois-ci : ton disponible baisse de 3 000. », sous « Non » « Ton disponible ne bouge pas » ; « Ajouter » grisé ; « Son argent est sur » prérempli Compte courant | browser |
| Happy path | « Oui », « Ajouter » | `POST /v1/assets` avec `fundedFromAssetId` et `holdingAccountId` Compte courant, `fundedFromBudget: true` ; cache `['budget']` invalidé | browser |
| Happy path | « Non », « Ajouter » | `fundedFromBudget: false` (PUL-393 CA11) ; cache du budget non touché | browser |
| Edge case  | Origine Compte courant, « Son argent est sur » changé en Compte pro, « Oui », « Ajouter » | `holdingAccountId` Compte pro | browser |
| Edge case  | Après « Oui », origine changée en Revolut ; puis origine remise à vide | réponse effacée, « Ajouter » grisé, « Son argent est sur » passe à Revolut ; question absente, « Son argent est sur » reste Revolut, « Ajouter » actif | browser |
| Edge case  | Dette ; « Compter dans mon budget du mois » sur oui ; flag éteint ; modification | ni question ni champ de création ; la modification garde le champ de la phase 3 seulement | browser |
| Edge case  | Compte en EUR séparé avec origine Livret EUR | question absente, « Ajouter » actif ; « Son argent est sur » propose Livret EUR seulement et prérempli Livret EUR | browser |
| Edge case  | Montant changé à 3 500 avec « Oui » | « … ton disponible baisse de 3 500. » | browser |
| Edge case  | Création refusée (400 « no budget this month ») | message d'erreur habituel du formulaire, dialogue ouvert | browser |
| Edge case  | Specs existantes du dialogue (création sans origine, modification) | vertes, mêmes chiffres | cli |
| Teardown   | Fin des specs | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ Nouvel élément                                │
│ (1) Nom · Type · Valeur 3 000                 │
│     Compter dans mon budget du mois : non     │
│ (2) Cet argent est sur un de tes comptes ?    │
│     [ Compte courant                       ▾ ]│
│     Compte courant passera de 5 000 à 2 000   │
│ (3) Cet argent compte-t-il déjà dans ton      │
│     budget ?                                  │
│     ○ Oui                                     │
│       Je le note en Dépense ce mois-ci : ton  │
│       disponible baisse de 3 000.             │
│     ○ Non                                     │
│       Ton disponible ne bouge pas             │
│ (4) Son argent est sur                        │
│     [ Compte courant                       ▾ ]│
│     Le compte du budget où cet argent se      │
│     trouve à la banque.                       │
│ (5)                  [ Annuler ] [ Ajouter ]  │
└──────────────────────────────────────────────┘
```

1. Champs existants de la création.
2. Question existante de PUL-393 et sa phrase.
3. Question nouvelle, `mat-radio-group` sans valeur au départ, une ligne d'effet sous chaque réponse, seulement quand `offersBudgetFunding` est vrai.
4. Champ de la phase 3, aussi en création pour un compte `own` séparé, prérempli par le compte d'origine.
5. « Ajouter » (`netWorth.form.add`, le bouton de création des trois apps), grisé tant que (3) est affichée sans réponse.

## Tasks to do

### `1)` « Son argent est sur » à la création

> Je dis où est l'argent d'un compte séparé dès que je le crée ; s'il vient d'un compte du budget, ce compte est proposé d'office.

1. `asset-form-dialog.schema.ts` : `holdingAccountRequest(value, original)` de la phase 3 accepte `original: Asset | null` et rend `{ list: 'holdingAccount', currency }` en création ; `buildAssetCreate` (`:128-156`) envoie `holdingAccountId` quand il est posé, que le compte est `own` et séparé, et qu'`isAccountOffered` le propose, comme `fundedFromAssetId` (`:124-137`).
2. `asset-form-dialog.ts` : le bloc `asset-holding-account` de la phase 3 s'affiche aussi en création (flag allumé, `own`, « Compter dans mon budget du mois » sur non), placé après le bloc du compte d'origine (`:269-289`) ; `setFundedFrom` (`:515`) pose `holdingAccountId` sur le compte choisi quand il n'est pas vide (le champ reste modifiable), ne touche pas le champ quand l'origine est vidée.

### `2)` La question B sans réponse par défaut

> Je choisis moi-même si cet argent comptait déjà dans mon budget, en lisant ce que fait chaque réponse.

1. `asset-form-dialog.schema.ts` : `AssetFormValue.fundedFromBudget: boolean | null`, `null` au départ ; `buildAssetCreate` envoie `fundedFromBudget` (vrai ou faux) quand `offersBudgetFunding({ fundedFromAssetId, currency, baseCurrency })` est vrai, jamais sinon ; `needsBudgetFundingAnswer(value, baseCurrency)` vrai quand la question est affichée et `fundedFromBudget` vaut `null`. `setFundedFrom` remet la réponse à `null` à chaque changement d'origine.
2. `asset-form-dialog.ts` : sous la phrase du compte d'origine (`:279-287`), libellé (`id` pour `aria-labelledby`), `mat-radio-group` (`data-testid="asset-funded-from-budget"`, `[value]` à `null`, modèle `goal-plan-apply-dialog.ts:263-284`) avec « Oui » puis « Non », la ligne d'effet sous chacun (`ph-no-capture`, montant formaté comme `fundedFromSentence` `:361`) ; `canSubmit` (`:449-457`) faux tant que `needsBudgetFundingAnswer`.
3. Clés `netWorth.form.fundedFromBudget`, `fundedFromBudgetYes`, `fundedFromBudgetNo`, `fundedFromBudgetYesEffect` (`{{amount}}`) dans `fr.json`, `en.json`, `de.json`, `it.json` (textes de `planner-notes.md`) ; la ligne de « Non » reprend `movementEffect.available.same`.

### `3)` Le budget relu après « Oui »

> La Dépense notée apparaît dans le mois sans recharger la page.

1. `core/asset/asset-api.ts` `create$` : quand la requête porte `fundedFromBudget: true`, `this.#budgetApi.cache.invalidate(['budget'])` comme `update$` (`:110-120`).

### `4)` Preuves de la couche

> Chaque comportement nouveau a vu son test rouge une fois.

1. Specs : `asset-form-dialog.schema.spec.ts` (`holdingAccountId` envoyé ou non, `fundedFromBudget` vrai, faux ou absent, réponse remise à `null`, préremplissage), `asset-form-dialog.spec.ts` (chaque ligne de la Test Scope, aucune réponse cochée, « Ajouter » grisé puis actif, phrases avec 3 000 et 3 500), `asset-api.spec.ts` (invalidation seulement avec « Oui »).
2. Casser une fois puis rétablir : la condition d'affichage de la question ; une réponse cochée d'office ; le blocage de « Ajouter » ; l'effacement au changement d'origine ; le préremplissage par l'origine ; l'invalidation.
3. `cd frontend && pnpm run typecheck:spec && pnpm exec ng test --include 'src/app/feature/net-worth/**' --include 'src/app/core/asset/**'` (une à une si `ng test` refuse plusieurs `--include`), `pnpm quality` à la racine, `pnpm test:lexicon`.
4. Commit `PUL-393 feat(web): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chantier Dupont créé séparé à 20 000 sans origine avec « Son argent est sur » Compte pro envoie `holdingAccountId` Compte pro ; Chantier Martin 3 000 depuis Compte courant préremplit Compte courant, changé en Compte pro il envoie Compte pro ; le champ est absent pour une dette, un compte compté dans le budget et flag éteint. |
| 2    | Chantier Martin 3 000 depuis Compte courant montre la question sans réponse cochée, « Je le note en Dépense ce mois-ci : ton disponible baisse de 3 000. » sous « Oui » et « Ton disponible ne bouge pas » sous « Non », et « Ajouter » grisé ; « Oui » envoie `fundedFromBudget: true`, « Non » `false` ; changer d'origine efface la réponse ; la question est absente sans origine, en EUR et en modification. |
| 3    | Après une création « Oui », le budget du mois est relu et montre la Dépense « Chantier Martin » 3 000 pointée ; après « Non », il n'est pas relu. |
| 4    | Chaque cassure fait échouer au moins une spec ; les commandes listées sont vertes. |
