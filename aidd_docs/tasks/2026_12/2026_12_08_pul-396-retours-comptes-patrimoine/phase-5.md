---
status: pending
---

# Instruction: Phase 5 — Android (Expo) : skeletons `Mon patrimoine`, virements `Budget ↔ Séparé`, `assetId` dans `TransactionSheet`, libellés directionnels, note « hors budget » et i18n

## Architecture projection

```txt
.
└── android/
    └── src/
        ├── app/(main)/(tabs)/(net-worth)/net-worth.tsx ✏️
        ├── app/(main)/(tabs)/(net-worth)/asset/[id].tsx ✏️
        ├── core/
        │   └── i18n/
        │       └── catalogs/
        │           ├── de.json ✏️
        │           ├── en.json ✏️
        │           ├── fr.json ✏️
        │           └── it.json ✏️
        └── features/
            ├── net-worth/
            │   ├── account-link.ts ✏️
            │   ├── transfer-draft.ts ✏️
            │   ├── transfer-draft.spec.ts ✏️
            │   ├── net-worth-queries.ts ✏️
            │   ├── net-worth-queries.spec.tsx ✏️
            │   ├── asset-detail-screen.spec.tsx ✏️
            │   ├── net-worth-screen-intro.spec.tsx ✏️
            │   └── components/
            │       ├── account-field.tsx ✏️
            │       ├── net-worth-skeleton.tsx ✅
            │       ├── asset-detail-skeleton.tsx ✅
            │       ├── transfer-sheet.tsx ✏️
            │       └── transfer-sheet.spec.tsx ✏️
            ├── transactions/
            │   ├── movement-form.ts ✏️
            │   ├── transaction-draft.ts ✏️
            │   ├── transaction-draft.spec.ts ✏️
            │   ├── transaction-mutations.ts ✏️
            │   ├── movement-impact.ts ✏️
            │   ├── movement-impact.spec.ts ✏️
            │   └── components/
            │       ├── transaction-sheet.tsx ✏️
            │       └── transaction-sheet.spec.tsx ✏️
            ├── budget-details/
            │   ├── month-impact.ts ✏️
            │   └── components/
            │       ├── budget-line-sheet.tsx ✏️
            │       ├── budget-line-sheet.spec.tsx ✏️
            │       ├── impact-confirm-sheet.tsx ✏️
            │       └── impact-confirm-sheet.spec.tsx ✏️
            └── templates/
                └── components/
                    ├── template-line-sheet.tsx ✏️
                    └── template-line-sheet.spec.tsx ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Suites Jest Android (`android/`) avec fixtures patrimoine (`Compte courant` budget CHF, `3ème pilier` séparé CHF, comptes EUR, budget du mois) | environnement de test prêt | cli |
| Happy path | Rendu initial en attente (`isPending: true`) de `net-worth.tsx` et `asset/[id].tsx` | `NetWorthSkeleton` et `AssetDetailSkeleton` s'affichent avec bones statiques `hero.tile` (`accessibilityRole="progressbar"`, sans shimmer) ; `history.isFetchingNextPage` conserve `<ActivityIndicator />` en pied de liste | cli |
| Happy path | `TransferSheet` en création depuis Compte courant vers 3ème pilier (4 500 CHF) | `SegmentedPicker` « Compté comme : Épargne (défaut) / Dépense » + description préremplie modifiable ; `useBudgetPeriods` + `useBudgetDetails` alimentent `ImpactBlock` avec le mois cible ; la validation appelle la mutation cross-side et invalide activement `netWorthKeys.all` ET `budgetKeys` | cli |
| Happy path | `TransactionSheet` (`+` rapide) en création Épargne libre 4 500 CHF (`Pris sur : Compte courant`, `Versée sur : 3ème pilier`) | `counterpart-field` + `ExpenseSuggestion` optionnelle rendus, `ImpactBlock` annonce Disponible −4 500 + les deux comptes, payload `TransactionCreate` porte `assetId` | cli |
| Happy path | `TransactionSheet` en édition d'une `Transaction` libre `income` déjà liée (`assetId = 3ème pilier`) | le champ `Tiré de` est affiché et éditable (mise à jour/effacement persistés) ; en création de `income`, pas de champ `Tiré de` | cli |
| Happy path | Vérifier les libellés directionnels sur `TransactionSheet`, `BudgetLineSheet` et `TemplateLineSheet` | `expense` → « Payé depuis », `saving` → « Pris sur », `income` → « Reçu sur » | cli |
| Happy path | Choisir un compte séparé comme compte principal sur `TransactionSheet`, `BudgetLineSheet` et `TemplateLineSheet` | `ImpactBlock` affiche la note explicite « hors budget » (différenciée `income` vs `expense`/`saving`) et l'inclut dans `accessibilityLabel` | cli |
| Edge case | Virement `Budget ↔ Séparé` à une date sans budget mensuel ; ou en EUR avec budget CHF ; ou édition d'un `asset_transfer` existant | date sans budget : soumission bloquée + message explicite ; EUR : conversion via `useCurrencyRate` + `convertMovementAmount` ; édition d'un `asset_transfer` : « Vers » limité au même côté | cli |
| Edge case | `android/src/core/i18n/catalog-parity.spec.ts` et `pnpm deps:check:android` | parité exacte des 4 catalogues (`fr`/`en`/`de`/`it`) avec interpolation `%{param}`, zéro dépendance circulaire | cli |
| Teardown | Fin des tests Jest | aucun artefact temporaire | cli |

## Wireframe

```txt
┌────────────────────────────────────────┐
│ (1) HeroAppBar (retour · titre)        │
├────────────────────────────────────────┤
│ (2) HeroZone (bones statiques hero.tile│
│     sans shimmer)                      │
│     [ ██████ ]         (eyebrow)       │
│     [ ████████████ ]   (montant)       │
│     [ ██████████ ]     (sous-texte)    │
├────────────────────────────────────────┤
│ (3) ContentZone                        │
│     [ ██████ ]         (en-tête sect.) │
│     ┌────────────────────────────────┐ │
│     │ [ ████████ ]          [ ████ ] │ │
│     │ [ ███████ ]           [ ████ ] │ │
│     │ [ █████████ ]         [ ████ ] │ │
│     └────────────────────────────────┘ │
└────────────────────────────────────────┘

┌────────────────────────────────────────┐
│ (4) TransferSheet (FormModal)          │
│     AmountField · Date · De · Vers     │
│     (5) Si Budget↔Séparé :             │
│         SegmentedPicker Épargne/Dépense│
│         TextInput Description          │
│     (6) ImpactBlock (mois + 2 comptes) │
│     [ Noter le virement ]              │
└────────────────────────────────────────┘
```

1. Barre supérieure `HeroAppBar` conservée au-dessus du skeleton.
2. `HeroZone` contenant les barres statiques `hero.tile` (fidèle à `HomeHeroSkeleton` et `BudgetDetailSkeleton`, sans shimmer, `accessibilityRole="progressbar"`).
3. `ContentZone` présentant la structure de carte d'historique (`AssetDetailSkeleton`) ou de groupes d'actifs (`NetWorthSkeleton`).
4. Modale `TransferSheet` proposant les deux côtés en création et le même côté en édition.
5. Contrôles conditionnels inter-côtés : sélecteur `Épargne` (défaut) / `Dépense` pour `Budget → Séparé`, description préremplie modifiable, ou `FieldError` si aucun budget n'existe pour la période ou si le taux FX est indisponible.
6. `ImpactBlock` affichant l'effet sur le budget du mois cible et sur les deux comptes.

## Tasks to do

### `1)` Créer les skeletons Android pour `Mon patrimoine` (liste et détail)

> Les chargements initiaux de `net-worth.tsx` et `asset/[id].tsx` utilisent les bones statiques `hero.tile` sans shimmer.

1. Créer `android/src/features/net-worth/components/net-worth-skeleton.tsx` (`NetWorthSkeleton`) et `android/src/features/net-worth/components/asset-detail-skeleton.tsx` (`AssetDetailSkeleton`) selon le modèle de `HomeHeroSkeleton` (`HeroZone` + `hero.tile` statiques, `RADIUS.sm`, `accessibilityRole="progressbar"`, `accessibilityLabel={t("common.loading")}`, sans shimmer).
2. Remplacer `<ActivityIndicator />` en chargement initial par `<NetWorthSkeleton />` dans `android/src/app/(main)/(tabs)/(net-worth)/net-worth.tsx` et par `<AssetDetailSkeleton />` dans `android/src/app/(main)/(tabs)/(net-worth)/asset/[id].tsx`, en conservant le `<ActivityIndicator />` de pagination (`history.isFetchingNextPage`) intact.

### `2)` Libellés directionnels et note « hors budget » sur Android

> Les 3 feuilles de mouvement Android utilisent `Payé depuis` / `Pris sur` / `Reçu sur` et affichent la note « hors budget » dès qu'un compte séparé est compte principal.

1. Dans `android/src/features/net-worth/account-link.ts` et `account-field.tsx`, ajouter `accountLabelKey(kind)` (`expense` → `Payé depuis`, `saving` → `Pris sur`, `income` → `Reçu sur`) et l'utiliser sur le `<AccountField>` principal dans `transaction-sheet.tsx`, `budget-line-sheet.tsx` et `template-line-sheet.tsx`.
2. Dans `android/src/features/budget-details/components/impact-confirm-sheet.tsx` et `android/src/features/transactions/movement-impact.ts`, afficher la note explicite « hors budget » (différenciée `income` vs `expense`/`saving`) dans `ImpactBlock` (et son `accessibilityLabel`) dès que le compte principal est séparé, et la raccorder sur `transaction-sheet.tsx`, `budget-line-sheet.tsx` et `template-line-sheet.tsx`.

### `3)` Ajouter `assetId` sur les mouvements libres dans `TransactionSheet`

> Le `+` rapide Android aligne les mouvements libres sur les prévisions pour `Versée sur` / `Dette remboursée`, et rend `Tiré de` éditable en modification sur un Revenu libre déjà lié.

1. Dans `movement-form.ts`, `transaction-draft.ts`, `transaction-mutations.ts`, `movement-impact.ts` et `budget-details/month-impact.ts` : ajouter `assetId: string | null` au draft, au payload de création/mise à jour/restauration, à `matchesSubmittedCreate`, à `MovementDraft` et à `transactionItem(transaction)`.
2. Dans `android/src/features/transactions/components/transaction-sheet.tsx` : pour les mouvements libres hors retrait d'objectif (`isFreeMovement && !transaction?.sourceSavingsGoalId`), raccorder `useCounterpartChoices`, afficher `<AccountField testID="counterpart-field">` + `<ExpenseSuggestion>` pour `expense`/`saving`, afficher `<AccountField testID="counterpart-field">` (« Tiré de ») pour `income` **uniquement en mode édition si `transaction.assetId !== null`** (éditable, changement et effacement persistés — jamais en création de `income`), réconcilier via `keptCounterpart`, et transmettre `assetId` à l'impact et aux soumissions (omettre `assetId` sur un retrait d'objectif).

### `4)` Supporter les virements `Budget ↔ Séparé` dans `TransferSheet`, `transfer-draft.ts` et `net-worth-queries.ts`

> Un virement inter-côtés à la création résout le budget du mois, gère la conversion FX, affiche l'impact et rafraîchit immédiatement les écrans visibles.

1. Dans `android/src/features/net-worth/transfer-draft.ts`, étendre `TransferDraft` pour le mode inter-côtés (`allowCrossSide` en création, `kind: "saving" | "expense"` défaut `"saving"`, `name` prérempli modifiable, validation et builders `TransactionCreate` avec `transactionDate` + `checkedAt` alignés sur le jour choisi — `now` pour aujourd'hui, début de journée locale pour un jour passé — et `EffectItem`, édition d'un `asset_transfer` limitée au même côté).
2. Dans `android/src/features/net-worth/components/transfer-sheet.tsx`, lire `useUserSettings()` (`payDayOfMonth`), résoudre la période via `getBudgetPeriodForDate`, charger `useBudgetPeriods(isCrossSide ? period.year : null)` et `useBudgetDetails(isCrossSide ? matchedBudgetId : null)`, charger `useCurrencyRate` + `convertMovementAmount` si `currency !== baseCurrency`, afficher le sélecteur `Épargne`/`Dépense` + description + erreur si budget/taux manquant + `ImpactBlock` sur le mois cible.
3. Dans `android/src/features/net-worth/net-worth-queries.ts`, ajouter `useCreateCrossSideTransfer` qui appelle `createTransaction` et invalide **activement** `netWorthKeys.all` (sans `refetchType: "none"`) ainsi que `budgetKeys.details()`, `budgetKeys.list()` et `goalKeys.all`.

### `5)` Traductions Android (4 langues) et tests

> Les 4 catalogues Android sont complets et toute la suite Android passe.

1. Mettre à jour `android/src/core/i18n/catalogs/{fr,en,de,it}.json` (avec syntaxe `%{param}`).
2. Mettre à jour et compléter toutes les specs Android listées dans la projection.
3. Exécuter `cd android && pnpm test`, `pnpm --dir android quality` et `pnpm deps:check:android`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `NetWorthSkeleton` et `AssetDetailSkeleton` s'affichent pendant le chargement initial (bones statiques `hero.tile`, `accessibilityRole="progressbar"`, sans shimmer) tandis que `history.isFetchingNextPage` conserve `<ActivityIndicator />`. |
| 2 | `TransactionSheet`, `BudgetLineSheet` et `TemplateLineSheet` affichent `Payé depuis` / `Pris sur` / `Reçu sur` ; `ImpactBlock` affiche la note « hors budget » (et l'inclut dans `accessibilityLabel`) dès qu'un compte séparé est sélectionné comme compte principal. |
| 3 | `TransactionSheet` gère `assetId` sur les mouvements libres (`Versée sur`/`Dette remboursée` + `ExpenseSuggestion` en Épargne/Dépense ; `Tiré de` éditable uniquement en modification sur un Revenu déjà lié) et met à jour `ImpactBlock` et les payloads. |
| 4 | `TransferSheet` permet la création `Budget ↔ Séparé` (nature `Épargne` défaut / `Dépense`, description préremplie modifiable, aperçu du mois cible, conversion FX, blocage si mois sans budget) et rafraîchit immédiatement `netWorthKeys.all` + budgets ; l'édition d'un `asset_transfer` reste même côté. |
| 5 | `catalog-parity.spec.ts`, les tests Jest Android, `pnpm --dir android quality` et `pnpm deps:check:android` passent tous au vert. |
