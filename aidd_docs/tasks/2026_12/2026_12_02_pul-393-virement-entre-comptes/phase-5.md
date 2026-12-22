---
status: pending
---

# Instruction: Couche E : iOS

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── App/NetWorthAccountsUITestHarness.swift ✏️
    │   ├── Core/Network/Endpoints.swift ✏️
    │   ├── Resources/Localizable.xcstrings ✏️
    │   ├── Domain/
    │   │   ├── Models/
    │   │   │   ├── AssetTransfer.swift ✅
    │   │   │   ├── AssetHistory.swift ✏️
    │   │   │   └── Asset.swift ✏️
    │   │   ├── Services/AssetService.swift ✏️
    │   │   └── Store/AssetStore.swift ✏️
    │   ├── Shared/Components/
    │   │   ├── AccountPickerField.swift ✏️
    │   │   ├── ImpactBlock.swift ✏️
    │   │   └── MovementSheet/MovementImpact.swift ✏️
    │   └── Features/NetWorth/
    │       ├── TransferFormDraft.swift ✅
    │       ├── TransferFormSheet.swift ✅
    │       ├── NetWorthAssetRow.swift ✏️
    │       ├── NetWorthView.swift ✏️
    │       ├── AssetDetailView.swift ✏️
    │       ├── AssetHistoryRow.swift ✏️
    │       ├── AssetFormSheet.swift ✏️
    │       └── AssetFormDraft.swift ✏️
    └── PulpeTests/
        ├── Helpers/MockAssetService.swift ✏️
        ├── Domain/
        │   ├── Models/AssetCodableTests.swift ✏️
        │   └── Store/AssetStoreTests.swift ✏️
        ├── Shared/Components/MovementImpactTests.swift ✏️
        └── Features/NetWorth/
            ├── TransferFormDraftTests.swift ✅
            ├── NetWorthAssetRowTests.swift ✏️
            ├── AssetHistoryModelTests.swift ✏️
            └── AssetFormDraftTests.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Swift Testing avec `MockAssetService` et `TestDataFactory.makeAsset` sur le jeu d'essai du ticket, flag `net_worth` allumé, `now` 2026-11-12T09:00:00Z, fuseau Europe/Zurich | stores et brouillons prêts | cli |
| Happy path | `Asset.rowMenuEntries` de Compte courant ; détail de Compte courant (CA1) | `.edit` puis `.transfer` ; action « Noter un virement » à côté de « Modifier » ; brouillon ouvert avec « De » Compte courant | system |
| Happy path | Brouillon : montant 600 (CA2) | « Vers » Revolut ; `MovementEffect.transfer` 5 000 → 4 400 et 200 → 800 ; payload sans `transferredAt` | system |
| Happy path | Brouillon de modification depuis l'entrée d'historique, 700, puis suppression (CA8, CA9) | payload `{ amount: 700 }` seul ; confirmation `ImpactConfirmSheet` « Supprimer ce virement ? » avec 4 300 → 5 000 et 900 → 200 | system |
| Happy path | `AssetFormDraft` séparé, 3 000, financé par Compte courant (CA11) | question présente, phrase « Compte courant passera de 5 000 à 2 000 », `AssetCreate.fundedFromAssetId` envoyé par `AssetStore.create` | system |
| Edge case  | CA4 à CA7 dans le brouillon | phrases, échange, « Aucun compte possible » et bouton désactivé, « Aucun autre compte en EUR. » | system |
| Edge case  | Date du 10 novembre ; date de demain (CA10) | `transferredAt` = `Calendar.current.startOfDay` du 10 ; ligne « Revolut : déjà compris dans ta saisie du 11 novembre » ; le `DatePicker` s'arrête à aujourd'hui | system |
| Edge case  | Entrée « Création de Chantier Martin » (CA14, CA15) | seul le montant se modifie ; « Supprimer la ligne » → « Supprimer cette ligne ? » | system |
| Edge case  | Décodage d'une entrée `movement` avec `transfer`, sans `transfer`, et d'un type inconnu | `transfer` lu ; `nil` ; erreur comme aujourd'hui | cli |
| Edge case  | Deux comptes du même nom dans un bloc | deux lignes distinctes (`ForEach` par `accountId`) | system |
| Edge case  | Formulaires existants qui lisent `AccountPickerField` et `ImpactBlock` | inchangés, tests existants verts | cli |
| Teardown   | Fin des suites | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1) Annuler   Noter un virement      │
├──────────────────────────────────────┤
│ (2) Montant              600         │
│     Date            12 nov. 2026     │
│ (3) De             Compte courant  › │
│ (4) Vers           Revolut         › │
│ (5) Les comptes séparés du budget …  │
│ (6) Ton disponible ne bouge pas      │
│     Compte courant  5 000 → 4 400    │
│     Revolut           200 → 800      │
│ (7) [      Noter le virement      ]  │
│ (8)    Supprimer le virement         │
├──────────────────────────────────────┤
│ (9) Historique (AssetDetailView)     │
│  ⇄ Virement vers Revolut  12 nov −600│
└──────────────────────────────────────┘
```

1. Barre de la feuille : « Annuler », titre « Noter un virement », « Modifier le virement » ou le libellé traduit `creation` d'une ligne de création.
2. Montant (même champ que la valeur d'`AssetFormSheet.swift:66-83`) et date (`DatePicker` avec `in: ...Date()`), date en lecture seule pour une ligne de création.
3. « De » : `AccountPickerField` sur `.transferFrom`, sans « Aucun » ; lecture seule pour une ligne de création ou un compte supprimé.
4. « Vers » : `.transferTo(fromId:selectedId:)`, « Aucun compte possible » quand vide.
5. Phrase de `AccountSides.transferToHint`.
6. `MovementImpact` de `MovementEffect.transfer`, ligne « déjà compris », ocre sous zéro.
7. Bouton principal, désactivé sans « Vers » ou sans montant > 0 ; « Enregistrer » en modification.
8. Suppression en modification, confirmée par `ImpactConfirmSheet`.
9. Entrée de virement : icône `arrow.left.arrow.right` (« Virement »), bouton qui ouvre la feuille ; les autres entrées ne changent pas.

## Tasks to do

### `1)` Le modèle et le service du virement (CA2, CA3, CA8, CA9, CA11)

> L'app lit et écrit un virement avec la forme de l'API, et une app d'avant n'a rien à apprendre.

1. `AssetTransfer.swift` : `AssetTransfer` (`Codable`, `Identifiable`, `Hashable`), `AssetTransferCreate` (`transferredAt` omis quand `nil`), `AssetTransferUpdate` (clés absentes non encodées, `transferredAt` encodé `null` pour aujourd'hui) ; dates en `.iso8601`.
2. `AssetHistory.swift` : `case movement(…, transfer: AssetTransfer?)`, décodé avec `decodeIfPresent` (`:56-75`), l'erreur sur un type inconnu reste.
3. `Asset.swift` : `AssetCreate.fundedFromAssetId: String?` (`:122-132`).
4. `Endpoints.swift` (`:88-94`, `:202-209`) : trois chemins `assets/transfers` ; `AssetService.swift` (`:4-16`, `:39-47`) : `createTransfer`, `updateTransfer(id:_:)`, `deleteTransfer(id:)` ; `MockAssetService` et `NetWorthUITestAssetService` (`NetWorthAccountsUITestHarness.swift:151-225`) s'y conforment.
5. `AssetStore.swift` : `createTransfer`, `updateTransfer`, `deleteTransfer` par `write {}` (`:235-246`) puis rechargement ; `create` (`:156-165`) recopie `fundedFromAssetId` ; `transferEffect(before:after:)` sur `MovementEffect.transfer` avec les comptes et taux chargés.
6. `AssetCodableTests` : encodage des trois corps, décodage avec et sans `transfer`, type inconnu ; `AssetStoreTests` : `fundedFromAssetId` envoyé, rechargement après chaque écriture.

### `2)` Le champ de compte et la ligne « déjà compris » (CA4 à CA7, CA10)

> Le champ sert « De », « Vers » et la question sans filtrer, et le bloc nomme la saisie qui comprend déjà le virement.

1. `AccountPickerField.swift` : `var request: AccountListRequest?` qui remplace la demande calculée (`:73-77`), `var noneTitle: String? = AppLocale.string("Aucun")` (`nil` : pas de choix vide, `:132-141`), `var emptyTitle: String?` (affiché, désactivé, quand rien n'est proposé).
2. `ImpactBlock.swift` : `AccountLine` (`:48-81`) dit « %@ : déjà compris dans ta saisie du %@ » quand `includedIn` est posé (`Formatters.dayMonthLabel`) ; `ForEach` par `accountId` (`:160`) ; `MovementImpact.swift` passe `includedIn` et n'affiche aucune figure du disponible quand `delta` vaut 0 (le vérifier, sinon le faire).
3. `MovementImpactTests` : ligne `includedIn`, deux comptes de même nom, lignes existantes inchangées.

### `3)` La feuille du virement (CA2, CA4 à CA10, CA14, CA15)

> Noter, modifier et supprimer un virement ou une ligne de création se fait dans une seule feuille.

1. `TransferFormDraft.swift` : état (montant, jour, « De », « Vers », virement enregistré), `keptTransferTo` à chaque changement de « De » (`storedFromId`/`storedToId` du virement enregistré), `canSubmit`, instant (début du jour local hors aujourd'hui), corps de création et de modification (champs changés seuls), règles de la ligne de création et du compte supprimé.
2. `TransferFormSheet.swift` : régions du Wireframe, `ImpactConfirmSheet` pour la suppression (`after: nil`), toast d'échec comme `NetWorthView.swift:305`.
3. `TransferFormDraftTests` : chaque ligne du Test Scope sur le brouillon.

### `4)` Les entrées : menu, détail et historique (CA1, CA3, CA8, CA14)

> « Noter un virement » s'offre là où le ticket le dit, et une entrée de virement s'ouvre d'un toucher.

1. `NetWorthAssetRow.swift` : `NetWorthRowMenuEntry.transfer` juste après `.edit`, `Asset.rowMenuEntries(offersDefault:offersTransfer:)` (`:22-27`) ; `NetWorthView.swift` (`:82-87`, `:253-272`) ouvre la feuille.
2. `AssetDetailView.swift` : action « Noter un virement » à côté de « Modifier » (`summary()`, `:81`) ; une entrée avec `transfer` devient un `Button` (`:96-104`) qui ouvre la feuille ; rechargement au retour comme `editDismissed` (`:128`).
3. `AssetHistoryRow.swift` : pour une entrée avec `transfer`, libellé traduit tiré de `transfer.label` (« Virement vers %@ », « Virement de %@ » ou « Virement d'%@ », « Création de %@ » ou « Création d'%@ », la forme élidée choisie par `label.nameStartsWithVowel` sans règle d'élision dans l'app, ou les trois formes fixes « … un compte supprimé » quand `name` vaut `nil`), jamais `name` ; icône et libellé d'accessibilité « Virement » ; légende grise inchangée (`:18-43`). Le modèle `AssetTransfer` décode `label` (`AssetCodableTests`).
4. `NetWorthAssetRowTests` (ordre, absent sur dette, archivé, Chantier Lyon) et `AssetHistoryModelTests` (entrée de virement touchable et nommée par son `label` en français et en anglais, compte supprimé, entrée simple inerte).

### `5)` La question à la création d'un compte séparé (CA11 à CA13)

> Un compte séparé qui prend son argent sur un compte du budget le dit à la création.

1. `AssetFormDraft.swift` : `fundedFromAssetId`, demande `.creationSource` depuis devise, sens, côté et valeur ; `createPayload` (`:132-137`) ne l'envoie que si `.creationSource` le propose encore (valeur passée à 0, dette, compte remis dans le budget ou autre devise après le choix : rien n'est envoyé) ; phrase tirée de `MovementEffect.transfer`.
2. `AssetFormSheet.swift` : sous `countsInBudgetBlock` (`:117-134`), en création seulement, `AccountPickerField` « Cet argent est sur un de tes comptes ? » avec `noneTitle` « Non », caché quand la liste est vide, phrase dessous.
3. `AssetFormDraftTests` : question présente, absente (dette, 0, négatif, modification, rien à proposer), phrase, payload, choix abandonné quand la liste ne le propose plus.

### `6)` Textes et preuves de la couche

> Les textes existent dans les quatre langues, et chaque règle a vu son test rouge une fois. Dans chaque tâche de la phase, les specs s'écrivent avant le code et se voient d'abord rouges ; la cassure puis le rétablissement prouvent en plus les assertions qui touchent du code existant.

1. `Localizable.xcstrings` : textes de la table « UI text » de `planner-notes.md` en fr, en, de, it, formes élidées comprises (même texte que la forme simple en en/de/it). Pour les libellés `creation` en en/de/it, reprendre d'abord le mot que les catalogues emploient déjà pour la création d'un compte (`grep -rni` sur « create », « creat », « erstell », « eröffn », « crea », « apert » dans les catalogues) ; à défaut, ceux de `planner-notes.md`. Puis `pnpm test:lexicon` à la racine.
2. Casser une fois puis rétablir : l'entrée `.transfer` sans `offersTransfer` ; l'échange de « De » ; l'instant du jour passé ; `fundedFromAssetId` dans `AssetStore.create` ; le `ForEach` par nom.
3. `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO`, cible `PulpeTests` entière, nombre de tests exécutés lu ; `swiftlint` sans nouvel avertissement sur les fichiers touchés.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Les trois corps s'encodent comme l'API les attend, une entrée avec `transfer` se décode, une sans `transfer` aussi, un type inconnu lève encore ; `AssetStore.create` envoie `fundedFromAssetId`. |
| 2    | Le bloc d'un virement daté du 10 novembre dit « Revolut : déjà compris dans ta saisie du 11 novembre » ; deux comptes de même nom donnent deux lignes ; les blocs existants ne changent pas. |
| 3    | Le brouillon rend CA2, CA4 à CA10, CA14 et CA15 avec les chiffres du ticket et produit les corps attendus. |
| 4    | `.transfer` suit `.edit`, absent sur Crédit auto, Ancien et Chantier Lyon ; le détail propose l'action à côté de « Modifier » ; une entrée avec `transfer` s'ouvre, une sans reste inerte. |
| 5    | Chantier Martin financé par Compte courant affiche la phrase 5 000 → 2 000 et envoie `fundedFromAssetId` ; la question est absente dans chaque cas de CA13. |
| 6    | Les textes existent en quatre langues ; chaque cassure listée fait échouer un test ; `PulpeTests` vert avec un nombre exécuté lu et non nul. |
