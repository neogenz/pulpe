---
status: pending
---

# Instruction: Android : réglage, champ « Compte », sections, bloc d'effet, annonces

## Architecture projection

```txt
.
└── android/src/
    ├── core/i18n/catalogs/
    │   ├── fr.json ✏️
    │   ├── en.json ✏️
    │   ├── de.json ✏️
    │   └── it.json ✏️
    ├── app/(main)/(tabs)/(net-worth)/net-worth.tsx ✏️
    ├── app/(main)/(tabs)/(home)/settings/default-account.tsx ✏️
    ├── app/(main)/(tabs)/(home,budgets,goals,templates)/budget/[id].tsx ✏️
    ├── app/(main)/(tabs)/(home,budgets,goals,templates)/budget/[id]/line/[lineId].tsx ✏️
    ├── app/(main)/(tabs)/(templates)/template/[id].tsx ✏️
    └── features/
        ├── net-worth/
        │   ├── account-link.ts ✏️
        │   ├── account-link.spec.ts ✏️
        │   ├── use-account-selection.ts ✏️
        │   ├── asset-form-draft.ts ✏️
        │   ├── asset-form-draft.spec.ts ✏️
        │   ├── net-worth-queries.ts ✏️
        │   └── components/
        │       ├── account-field.tsx ✏️
        │       ├── account-choice-list.tsx ✏️
        │       ├── asset-form-sheet.tsx ✏️
        │       └── asset-group-card.tsx ✏️
        ├── transactions/
        │   ├── movement-impact.ts ✏️
        │   ├── movement-impact.spec.ts ✏️
        │   ├── movement-line-choices.ts ✏️
        │   ├── movement-line-choices.spec.ts ✏️
        │   ├── transaction-mutations.ts ✏️
        │   ├── transaction-mutations.spec.ts ✅
        │   └── components/
        │       ├── transaction-sheet.tsx ✏️
        │       ├── movement-line-picker.tsx ✏️
        │       └── movement-postpone-action.tsx ✏️
        ├── budget-details/
        │   ├── month-impact.ts ✏️
        │   ├── month-impact.spec.ts ✏️
        │   ├── budget-details-selectors.ts ✏️
        │   ├── budget-details-selectors.spec.ts ✏️
        │   ├── catch-up-plan.spec.ts ✏️
        │   ├── spread/components/spread-existing-sheet.tsx ✏️
        │   └── components/
        │       ├── budget-line-sheet.tsx ✏️
        │       ├── impact-confirm-sheet.tsx ✏️
        │       ├── budget-line-detail-overlays.tsx ✏️
        │       └── separated-account-section.tsx ✅
        ├── templates/
        │   ├── template-api.ts ✏️
        │   ├── template-vm.ts ✏️
        │   ├── template-vm.spec.ts ✏️
        │   └── components/
        │       ├── template-line-sheet.tsx ✏️
        │       └── template-lines.tsx ✏️
        └── current-month/
            ├── current-month-view-model.ts ✏️
            ├── current-month-view-model.spec.ts ✏️
            └── components/
                ├── to-point-page.tsx ✏️
                └── home-todo-card.tsx ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Fixtures jest du jeu d'essai (types `pulpe-shared`) ; en local, l'app Expo sur l'API locale, flag `net_worth` allumé | disponible 6 000, fortune 25 000 | system |
| Happy path | `asset-form-draft` sur non, compte par défaut (CA1, CA6) ; carte d'un compte séparé (CA3) ; réglage et menu du compte par défaut (CA5) | texte CA1, « Revolut ne sera plus ton compte par défaut » ; badge ; Chantier Dupont absent | system |
| Happy path | `account-link` : champ « Compte » (CA7, CA18) | groupes own, owe, « Séparés du budget » via `accountChoices` partagé | system |
| Happy path | `budget-details-selectors` (CA11, CA14) ; `current-month-view-model` À pointer (CA30) | section après les autres, « Entrées 10 000 · Sorties 8 000 » ; groupe par compte compté dans « … à pointer » | system |
| Happy path | `movement-impact` et `ImpactBlock` : CA24–CA28 ; montants masqués | textes et chiffres du ticket ; noms gardés, chiffres cachés | system |
| Happy path | Annonces hors formulaire (CA29) : `unplannedHint`, `deleteNoMove`, report, `propagationAvailableImpact`, lissage, `overLine` | « Ton disponible ne bouge pas » et « Chantier Dupont : 17 000 → 20 000 » ; « Carreleur est dépassée : le surplus sort de Chantier Dupont. » ; `fromMonth` ignore Carreleur | system |
| Happy path | `movement-line-choices` (CA12) ; `template-vm` (CA21, CA28) | Carreleur proposée sous Chantier Dupont ; ligne de modèle hors totaux, « Le disponible de départ du modèle ne bouge pas » | system |
| Edge case  | `transaction-mutations` : mouvement créé sur Chantier Dupont | ajouté à sa section du cache, jamais à `transactions` | system |
| Edge case  | Flag éteint (CA4, CA28) avec un mouvement séparé | ni réglage ni champ ; bloc limité au disponible ; section affichée | system |
| Happy path | App sur l'API locale : parcours CA8, CA13, CA31 | section, disponible 6 000 puis 1 000, objectif 500 | system |
| Teardown   | jest sans état partagé ; base locale remise par `bun run supabase:reset` | état de départ | system |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1) budget/[id] : Disponible 6 000    │
├──────────────────────────────────────┤
│ (2) Prévisions / Mouvements (budget)  │
├──────────────────────────────────────┤
│ (3) Chantier Dupont [Séparé du budget]│
│     Ne compte pas dans Disponible…    │
│     Entrées 10 000 · Sorties 8 000    │
└──────────────────────────────────────┘
┌──────────────────────────────────────┐
│ (4) transaction-sheet : montant…      │
│ (5) AccountField + Séparés du budget  │
│ (6) ImpactBlock : verdict, A → B,     │
│     Chantier Dupont : 20 000 → 19 920 │
│ (7) [Enregistrer]                     │
└──────────────────────────────────────┘
```

1. En-tête du mois, part budget seulement (inchangé).
2. Listes du budget existantes, sans mouvement séparé.
3. Section d'un compte séparé, sous les autres, ordre alphabétique, même flag éteint.
4. Champs existants de la feuille.
5. `AccountField` groupé par `accountChoices` de `pulpe-shared`.
6. `ImpactBlock` d'`impact-confirm-sheet.tsx`, placé après `AccountField`.
7. Bouton d'enregistrement, jamais bloqué par le bloc.

## Tasks to do

### `1)` Le réglage et le compte par défaut

> Le réglage, son texte et le compte par défaut suivent la fonction partagée.

1. `asset-form-draft.ts`, `asset-form-sheet.tsx` : bascule « Compter dans mon budget du mois », texte CA1 sur non, avertissement CA6 ; absent flag éteint.
2. `asset-group-card.tsx` : badge « Séparé du budget » ; `net-worth.tsx` : menu « Utiliser par défaut dans le budget » seulement si `isAccountOffered(assets, { list: 'defaultAccount' }, id)` ; `net-worth-queries.ts` : réglages invalidés après une séparation.
3. `default-account.tsx` : options = `accountChoices(assets, { list: 'defaultAccount' })`.

### `2)` Le champ « Compte »

> Android ne garde aucune règle de liste à lui.

1. `account-link.ts` : `accountChoices` et `isAccountOffered` locaux supprimés au profit de `pulpe-shared` ; la présence du champ devient `isAccountFieldShown(isFlagOn, choices)` ; le reste (`startAccount`, `accountChange`, …) inchangé.
2. `use-account-selection.ts`, `account-field.tsx`, `account-choice-list.tsx` : groupe « Séparés du budget » avec badge.

### `3)` Sections du budget, du modèle et À pointer

> Les mouvements séparés ont leur section et se pointent, se modifient, se suppriment.

1. `budget-details-selectors.ts` : sections depuis `details.separatedAccounts`, filtre pointé et recherche appliqués ; `separated-account-section.tsx` : titre, badge, ligne, « Entrées · Sorties » par `BudgetFormulas` ; `budget/[id].tsx` les rend après les autres ; `budget/[id]/line/[lineId].tsx` trouve aussi la prévision dans une section (CA11).
2. `transaction-mutations.ts` `addToBudgetDetails` : place l'élément créé par `movementSide` (section ou `transactions`).
3. `template-api.ts` : `templateLinesResponseSchema` ; `template-vm.ts` totaux sur `data` seulement ; `template-lines.tsx` et `template/[id].tsx` : sections du modèle.
4. `current-month-view-model.ts`, `to-point-page.tsx`, `home-todo-card.tsx` : groupe par compte séparé sous les autres, compté dans « … à pointer » et « Tout est pointé » (CA30).

### `4)` Bloc d'effet dans les formulaires

> Le bloc vient du calculateur partagé et se place après le champ « Compte ».

1. `impact-confirm-sheet.tsx` `ImpactBlock` : lignes de compte, « Une fois pointée : » / « Une fois pointé : », négatif en ocre, devise du compte, chiffres masqués avec les montants, un seul `accessibilityLabel` (CA28).
2. `month-impact.ts`, `movement-impact.ts` : calcul délégué à `movementEffect` (mois = budget + sections, `separatedIds` = sections ∪ comptes séparés chargés, fortune, `rates`) ; types existants gardés pour les appelants ; `budget/[id]/line/[lineId].tsx` passe ce mois complet à ses overlays.
3. `transaction-sheet.tsx` : bloc déplacé après `AccountField` ; `budget-line-sheet.tsx` et `template-line-sheet.tsx` l'ajoutent (`templateLineEffect` pour le modèle).

### `5)` Annonces hors formulaire

> Chaque annonce d'effet reprend le verdict du bloc et ses lignes de compte.

1. `movement-line-choices.ts`, `movement-line-picker.tsx` : prévisions séparées sous leur compte (CA12), `unplannedHint` selon l'effet.
2. `budget-line-detail-overlays.tsx` (`deleteNoMove`), `movement-postpone-action.tsx`, `template-vm.ts` (`propagationAvailableImpact`), `spread-existing-sheet.tsx` : verdict et lignes de compte, calculés à l'affichage.
3. `overLine` : variante nommant le compte séparé ; `budget/[id]/line/[lineId].tsx` cache `budgets.catchUp.fromForecast` sur une prévision séparée ; `catch-up-plan.spec.ts` prouve que « Rattraper » ignore une prévision séparée.

### `6)` Textes

> fr, en, de, it en parité.

1. Clés nouvelles dans les quatre catalogues.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `cd android && pnpm exec jest src/features/net-worth` vert : CA1, CA3, CA4, CA5, CA6. |
| 2 | `pnpm exec jest src/features/net-worth/account-link.spec.ts` vert : CA7, CA18 ; plus aucune règle de liste dans `account-link.ts`. |
| 3 | `pnpm exec jest src/features/budget-details/budget-details-selectors.spec.ts src/features/transactions/transaction-mutations.spec.ts src/features/templates src/features/current-month` vert : CA11, CA13, CA14, CA21, CA22, CA30, CA32. |
| 4 | `pnpm exec jest src/features/transactions/movement-impact.spec.ts src/features/budget-details/month-impact.spec.ts` vert : CA24–CA28 avec les textes du ticket. |
| 5 | `pnpm exec jest src/features/transactions/movement-line-choices.spec.ts src/features/budget-details/catch-up-plan.spec.ts src/features/templates/template-vm.spec.ts` vert : CA12, CA29. |
| 6 | `cd android && pnpm run quality` vert ; parcours CA8, CA13, CA31 faits dans l'app sur l'API locale. |
