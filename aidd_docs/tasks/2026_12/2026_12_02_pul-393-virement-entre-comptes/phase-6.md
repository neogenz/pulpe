---
status: pending
---

# Instruction: Couche F : Android

## Architecture projection

```txt
.
└── android/src/
    ├── app/(main)/(tabs)/(net-worth)/net-worth.tsx ✏️
    ├── app/(main)/(tabs)/(net-worth)/asset/[id].tsx ✏️
    ├── core/
    │   ├── api/endpoints.ts ✏️
    │   ├── testing/net-worth-accounts.ts ✏️
    │   └── i18n/catalogs/
    │       ├── fr.json ✏️
    │       ├── en.json ✏️
    │       ├── de.json ✏️
    │       └── it.json ✏️
    └── features/
        ├── budget-details/
        │   ├── month-impact.ts ✏️
        │   ├── month-impact.spec.ts ✏️
        │   └── components/
        │       ├── impact-confirm-sheet.tsx ✏️
        │       └── impact-confirm-sheet.spec.tsx ✏️
        └── net-worth/
            ├── net-worth-api.ts ✏️
            ├── net-worth-queries.ts ✏️
            ├── net-worth-queries.spec.tsx ✏️
            ├── transfer-draft.ts ✅
            ├── transfer-draft.spec.ts ✅
            ├── asset-form-draft.ts ✏️
            ├── asset-form-draft.spec.ts ✏️
            ├── asset-detail-screen.spec.tsx ✏️
            └── components/
                ├── transfer-sheet.tsx ✅
                ├── transfer-sheet.spec.tsx ✅
                ├── account-field.tsx ✏️
                ├── account-field.spec.tsx ✏️
                ├── account-choice-list.tsx ✏️
                ├── account-choice-list.spec.tsx ✏️
                ├── asset-group-card.tsx ✏️
                ├── net-worth-rows.spec.tsx ✏️
                ├── asset-history-row.tsx ✏️
                ├── asset-history-row.spec.tsx ✅
                ├── asset-form-sheet.tsx ✏️
                └── asset-form-sheet.spec.tsx ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jest + Testing Library avec les fixtures `core/testing/net-worth-accounts.ts` complétées du jeu d'essai du ticket, `useFeatureFlag` `net_worth` vrai, horloge au 12 novembre, fuseau Europe/Zurich | écrans et feuilles rendus | cli |
| Happy path | Menu de Compte courant ; détail de Compte courant (CA1) | « Noter un virement » juste après « Modifier » ; action à côté de « Modifier » dans la barre ; feuille avec « De » Compte courant | system |
| Happy path | Montant 600 (CA2) | « Vers » Revolut ; « Ton disponible ne bouge pas », « Compte courant : 5 000 → 4 400 », « Revolut : 200 → 800 » ; corps sans `transferredAt` | system |
| Happy path | Ligne « Virement vers Revolut » touchée, 700, puis suppression (CA8, CA9) | « Modifier le virement » rempli ; `PATCH { amount: 700 }` ; `ImpactConfirmSheet` « Supprimer ce virement ? » 4 300 → 5 000 et 900 → 200 ; `DELETE` | system |
| Happy path | Création de Chantier Martin séparé, 3 000, sur Compte courant (CA11) | question sur « Non » par défaut ; « Compte courant passera de 5 000 à 2 000 » ; `fundedFromAssetId` envoyé | system |
| Edge case  | CA4 à CA7 dans la feuille | phrases, échange, « Aucun compte possible » et bouton désactivé, « Aucun autre compte en EUR. » | system |
| Edge case  | Date du 10 novembre ; `maximumDate` (CA10) | `transferredAt` = début du 10 en heure locale ; ligne « déjà compris dans ta saisie du 11 novembre » ; pas de date après aujourd'hui | system |
| Edge case  | Ligne « Création de Chantier Martin » (CA14, CA15) | seul le montant se modifie ; « Supprimer la ligne » → « Supprimer cette ligne ? » | system |
| Edge case  | Dette, archivé, Chantier Lyon ; question pour dette, 0, modification, sans compte (CA1, CA13) | aucune action ; aucune question | system |
| Edge case  | Ligne d'historique sans `transfer` ; listes « Compte » et compte d'en face existantes | inerte ; « Aucun » toujours présent, specs existantes vertes | system |
| Teardown   | Fin des specs | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1) Noter un virement            ✕   │
├──────────────────────────────────────┤
│ (2) Montant  [ 600 ]                 │
│     Date     [ 12.11.2026 ]          │
│ (3) De    [ Compte courant       ▾ ] │
│ (4) Vers  [ Revolut              ▾ ] │
│ (5) Les comptes séparés du budget …  │
│ (6) Ton disponible ne bouge pas      │
│     Compte courant : 5 000 → 4 400   │
│     Revolut : 200 → 800              │
│ (7) [      Noter le virement      ]  │
│ (8)    Supprimer le virement         │
├──────────────────────────────────────┤
│ (9) asset/[id] · historique          │
│  ⇄ Virement vers Revolut  12 nov −600│
└──────────────────────────────────────┘
```

1. En-tête du `FormModal` : « Noter un virement », « Modifier le virement » ou le libellé traduit `creation` d'une ligne de création.
2. Montant et date (sélecteur de `transaction-sheet.tsx:783-796`, `maximumDate` aujourd'hui) ; date en lecture seule pour une ligne de création.
3. « De » : `AccountField` sur `transferFrom`, sans « Aucun » ; lecture seule pour une ligne de création ou un compte supprimé.
4. « Vers » : `transferTo` avec « De » ; « Aucun compte possible » quand vide.
5. Phrase de `transferToHint`.
6. `ImpactBlock` de `transferEffect`, ligne « déjà compris », `overBudget` sous zéro (`impact-confirm-sheet.tsx:143-154`).
7. Bouton principal, désactivé sans « Vers » ou sans montant > 0 ; « Enregistrer » en modification.
8. Suppression en modification, confirmée par `ImpactConfirmSheet`.
9. Ligne de virement : icône `swap-horizontal` (« Virement »), pressable ; les autres lignes ne changent pas.

## Tasks to do

### `1)` L'API et les requêtes du virement (CA2, CA8, CA9, CA11)

> L'app écrit un virement par l'API et relit les comptes et l'historique ensuite.

1. `core/api/endpoints.ts` (`:75-81`) : chemins `assets/transfers` ; `net-worth-api.ts` : `createTransfer`, `updateTransfer`, `deleteTransfer` sur les schémas partagés.
2. `net-worth-queries.ts` (`useNetWorthMutation`, `:91`) : trois mutations qui invalident `netWorthKeys.all` ; vérifier que la clé de `useAssetHistory` (`:61`) en descend, sinon l'invalider aussi.
3. `net-worth-queries.spec.tsx` : appels et invalidations.

### `2)` Le champ de compte et la ligne « déjà compris » (CA4 à CA7, CA10)

> Le champ sert « De », « Vers » et la question, et le bloc nomme la saisie qui comprend déjà le virement.

1. `account-choice-list.tsx` : `noneLabel?: string | null` (`null` : pas de « Aucun », `:50-53`) ; `account-field.tsx` : même prop, plus `emptyLabel` (affiché, désactivé, quand rien n'est proposé).
2. `month-impact.ts` (`AccountLine`, `MonthEffect`, `:145-160`) porte `includedIn` ; une fonction y convertit le `MovementEffect` de `transferEffect` en `MonthEffect` (disponible neutre, sans `TransactionKind`) ; `impact-confirm-sheet.tsx` : `ImpactAccountLine` (`:31-37`) porte `accountId` et `includedIn`, `effectBlockFor` (`:188-215`) les recopie, `ImpactBlock` (`:60-165`) clé chaque ligne par `accountId` (`:145`, aujourd'hui par libellé) et dit « {name} : déjà compris dans ta saisie du {date} » (`core/ui/date-format.ts`) pour `includedIn` ; aucune figure du disponible quand `delta` vaut 0 (le vérifier, sinon le faire).
3. Specs : `noneLabel`, `emptyLabel`, conversion de l'effet d'un virement, ligne `includedIn`, deux comptes de même nom, rendus existants inchangés (`month-impact.spec.ts`, `impact-confirm-sheet.spec.tsx`).

### `3)` La feuille du virement (CA2, CA4 à CA10, CA14, CA15)

> Noter, modifier et supprimer un virement ou une ligne de création se fait dans une seule feuille.

1. `transfer-draft.ts` : état, `keptTransferTo` à chaque changement de « De » (`stored` du virement enregistré), `canSubmit`, instant (début du jour local hors aujourd'hui), corps de création et de modification (champs changés seuls), règles de la ligne de création et du compte supprimé.
2. `components/transfer-sheet.tsx` (`FormModal`, comme `asset-form-sheet.tsx`) : régions du Wireframe, `ImpactConfirmSheet` pour la suppression (`after: null`, comme `budget-line-detail-overlays.tsx:131-148`).
3. `transfer-draft.spec.ts`, `transfer-sheet.spec.tsx` : chaque ligne du Test Scope.

### `4)` Les entrées : menu, détail et historique (CA1, CA3, CA8, CA14)

> « Noter un virement » s'offre là où le ticket le dit, et une ligne de virement s'ouvre d'un toucher.

1. `asset-group-card.tsx` : `Menu.Item` « Noter un virement » juste après « Modifier » (`:275-282`) quand `offersTransfer` ; action relayée par `AssetActions` (`:34`) ; `net-worth.tsx` (`:110-126`, `:274`) ouvre la feuille.
2. `asset/[id].tsx` : `HeroAppBarAction` « Noter un virement » à côté de « Modifier » (`:105-108`) ; feuille montée comme `AssetFormSheet` (`:259-277`).
3. `asset-history-row.tsx` : une entrée avec `transfer` devient pressable avec l'icône et le libellé d'accessibilité « Virement » (`:77-110`, `LedgerRow` de `core/ui/ledger.tsx` accepte `onPress`), nommée par `netWorth.transfer.label.<kind>`, la clé `…Elided` quand `label.nameStartsWithVowel` est vrai (`from` et `creation`), sans aucune règle d'élision dans l'app, ou sa forme `…Deleted` quand `label.name` est `null`, jamais par `name` ; légende grise inchangée.
4. Specs : `net-worth-rows.spec.tsx` (ordre, absent sur dette, archivé, Chantier Lyon), `asset-detail-screen.spec.tsx` (action, ouverture), `asset-history-row.spec.tsx` (pressable avec `transfer`, inerte sans, libellé en français et en anglais, compte supprimé).

### `5)` La question à la création d'un compte séparé (CA11 à CA13)

> Un compte séparé qui prend son argent sur un compte du budget le dit à la création.

1. `asset-form-draft.ts` (`:14-24`, `:134`) : `fundedFromAssetId`, demande `creationSource`, envoi dans `assetCreatePayload` seulement si la liste le propose encore (valeur passée à 0, dette, compte remis dans le budget ou autre devise après le choix : rien n'est envoyé).
2. `asset-form-sheet.tsx` : après le bloc « Compter dans mon budget du mois » (`:309-343`), en création seulement, `AccountField` « Cet argent est sur un de tes comptes ? » avec `noneLabel` « Non », caché quand la liste est vide, phrase « {name} passera de {before} à {after} » tirée de `transferEffect`.
3. `asset-form-draft.spec.ts`, `asset-form-sheet.spec.tsx` : question présente, absente (dette, 0, négatif, modification, rien à proposer), phrase, corps, choix abandonné quand la liste ne le propose plus.

### `6)` Textes et preuves de la couche

> Les textes existent dans les quatre langues, et chaque règle a vu son test rouge une fois. Dans chaque tâche de la phase, les specs s'écrivent avant le code et se voient d'abord rouges ; la cassure puis le rétablissement prouvent en plus les assertions qui touchent du code existant.

1. Catalogues `fr`, `en`, `de`, `it` : textes de la table « UI text » de `planner-notes.md` (interpolation i18n-js `%{name}`), dont `fromElided` et `creationElided` (même texte que la clé simple en en/de/it). Pour les libellés `creation` en en/de/it, reprendre d'abord le mot que les catalogues emploient déjà pour la création d'un compte (`grep -rni` sur « create », « creat », « erstell », « eröffn », « crea », « apert » dans les catalogues) ; à défaut, ceux de `planner-notes.md`. Puis `pnpm test:lexicon` à la racine.
2. Casser une fois puis rétablir : l'entrée de menu sans `offersTransfer` ; l'échange de « De » ; le début du jour local ; `noneLabel` ; la question hors création.
3. `pnpm --dir android exec jest src/features/net-worth src/features/budget-details --coverage=false`, puis `pnpm --dir android type-check` et `pnpm --dir android lint`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Les trois mutations appellent les routes de l'API et rafraîchissent les comptes et l'historique. |
| 2    | « De » et « Vers » n'ont pas de « Aucun », « Vers » vide affiche « Aucun compte possible » désactivé ; le bloc d'un virement daté du 10 novembre dit « déjà compris dans ta saisie du 11 novembre » ; les listes et blocs existants ne changent pas. |
| 3    | La feuille rend CA2, CA4 à CA10, CA14 et CA15 avec les chiffres du ticket et envoie les corps attendus. |
| 4    | « Noter un virement » suit « Modifier » dans le menu et dans la barre du détail, absent sur Crédit auto, Ancien et Chantier Lyon ; une ligne avec `transfer` s'ouvre, une sans reste inerte. |
| 5    | Chantier Martin financé par Compte courant affiche la phrase 5 000 → 2 000 et envoie `fundedFromAssetId` ; la question est absente dans chaque cas de CA13. |
| 6    | Les textes existent en quatre langues ; chaque cassure listée fait échouer une spec ; Jest, `type-check` et `lint` verts. |
