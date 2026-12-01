---
status: pending
---

# Instruction: iOS : annonce avant d'enregistrer, suppression avec « Archiver plutôt »

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── App/
    │   │   ├── PulpeApp.swift ✏️
    │   │   ├── PulpeApp+StoreWiring.swift ✏️
    │   │   └── NetWorthAccountsUITestHarness.swift ✏️
    │   ├── Core/Network/Endpoints.swift ✏️
    │   ├── Domain/
    │   │   ├── Models/AssetBudgetImpact.swift ✅
    │   │   ├── Services/AssetService.swift ✏️
    │   │   └── Store/AssetStore.swift ✏️
    │   ├── Features/NetWorth/
    │   │   ├── AssetBudgetImpactWording.swift ✅
    │   │   ├── AssetFormSheet.swift ✏️
    │   │   └── NetWorthView.swift ✏️
    │   └── Resources/Localizable.xcstrings ✏️
    └── PulpeTests/
        ├── Helpers/MockAssetService.swift ✏️
        ├── Domain/
        │   ├── Models/AssetCodableTests.swift ✏️
        │   ├── Services/AssetServiceTests.swift ✏️
        │   └── Store/AssetStoreTests.swift ✏️
        └── Features/NetWorth/AssetBudgetImpactWordingTests.swift ✅
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | `MockAssetService` rendant les réponses du jeu de cas ([planner-notes.md](./planner-notes.md#the-shared-case-set-same-inputs-same-expected-text-in-the-three-apps-tests)) ; au simulateur `Pulpe Tests`, schéma `PulpeLocal` sur l'API locale et la base du jeu d'essai, flag `net_worth` allumé | disponible de novembre 11’000 | system |
| Happy path | Modifier Chantier Dupont, réglage sur non, Enregistrer (CA1) | `ImpactConfirmSheet` : « 3 mouvements d'octobre à novembre quittent ton budget. Ton disponible de novembre passe de 11’000 à 6’000. » | system |
| Happy path | Annuler (CA1) | retour au formulaire, aucun `PATCH` | system |
| Happy path | Confirmer (CA2) | `PATCH` puis l'Accueil et le détail du mois relus : sections, report 0, disponible 6’000 | system |
| Happy path | Remettre sur oui (CA4) ; séparer Compte courant (CA5) | annonce de retour 6’000 → 11’000 ; phrase « Compte courant ne sera plus ton compte par défaut. » et réglage « Aucun » | system |
| Happy path | Ouvrir le modèle après CA2 (CA6) | la ligne de Chantier Dupont dans sa section | system |
| Happy path | Après CA2, supprimer Chantier Dupont depuis son menu (CA10) | `ImpactConfirmSheet` : annonce de CA4, phrase d'historique, « Supprimer », « Archiver plutôt », « Annuler » ; « Archiver plutôt » archive | system |
| Edge case  | Compte sans mouvement (CA8) ; compte séparé sans mouvement supprimé | enregistrement direct ; `confirmationDialog` d'aujourd'hui | system |
| Edge case  | Compte archivé (CA9) | ni « Modifier » ni détail (inchangé) ; supprimé séparé avec mouvements : annonce sans « Archiver plutôt » | system |
| Edge case  | Calcul à blanc en échec | `ErrorBanner` du formulaire, rien d'enregistré | system |
| Teardown   | Tests sans état partagé ; `bun run supabase:reset` | base locale remise | system |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Feuille du compte : Compter dans mon      │
│     budget du mois [ non ]      [Enregistrer] │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (2) Séparer Chantier Dupont du budget ?       │
│     3 mouvements d'octobre à novembre         │
│     quittent ton budget.                      │
│     Ton disponible de novembre passe de       │
│     11’000 à 6’000.                           │
│ (3) [Confirmer]                               │
│     [Annuler]                                 │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (4) Supprimer Chantier Dupont ?               │
│     annonce de CA4 · phrase d'historique      │
│ (5) [Supprimer] [Archiver plutôt] [Annuler]   │
└──────────────────────────────────────────────┘
```

1. `AssetFormSheet` d'aujourd'hui ; Enregistrer demande le calcul à blanc quand le réglage change.
2. `ImpactConfirmSheet` par-dessus la feuille : titre « Séparer {nom} du budget ? » ou « Remettre {nom} dans le budget ? », une phrase par paragraphe (`\n`), la phrase du compte par défaut en dernier (CA5).
3. Confirmer enregistre et ferme la feuille ; Annuler (bouton intégré) ramène à la feuille.
4. `ImpactConfirmSheet` depuis `NetWorthView` pour un compte séparé dont des mouvements reviennent.
5. `primary` destructif « Supprimer », `secondary` « Archiver plutôt » (absent pour un compte archivé), annulation intégrée.

## Tasks to do

### `1)` Le calcul à blanc

> L'app lit les chiffres de l'annonce sur le serveur.

1. `AssetBudgetImpact.swift` : `struct AssetBudgetImpact: Decodable, Equatable` (`movementCount`, `firstMonth`, `lastMonth`, `currentMonth` en `{ month, year }`, `available: { before, after }?`).
2. `Endpoints.swift` : `case assetBudgetImpact(id: String, separatedFromBudget: Bool)`, chemin `/assets/\(id)/budget-impact`, liste des GET, paramètre de requête dans `urlRequest(baseURL:)`.
3. `AssetServicing.budgetImpact(id:separatedFromBudget:)`, `AssetService` ; `MockAssetService` et `NetWorthAccountsUITestHarness` s'y conforment.
4. `AssetStore.budgetImpact(id:separatedFromBudget:)`, jamais mis en cache.
5. Tests : `AssetCodableTests` (charge de CA1, `available` absent), `AssetServiceTests` (GET, chemin et paramètre, comme `BudgetDeleteRequestTests`).

### `2)` La phrase de l'annonce

> Une fonction pure compose l'annonce avec le jeu de cas commun aux trois apps.

1. `AssetBudgetImpactWording.message(_ impact:, leaving:, defaultAccountName:)` et `deletionMessage(_ impact:)` (annonce de retour puis la phrase d'historique d'aujourd'hui) : mois par `Formatters.monthNameInText(for:)`, année quand elle diffère de `currentMonth.year`, élision par `ReportWording.elides`, montants au format de l'app, phrases séparées par `\n`.
2. Clés nouvelles dans `Localizable.xcstrings` (fr, en, de, it), pluriel par `variations.plural`.
3. `AssetBudgetImpactWordingTests` : les huit cas du jeu commun, textes du ticket mot pour mot, et le message de suppression de CA10.

### `3)` L'annonce dans la feuille du compte

> Changer le réglage d'un compte qui a des mouvements demande une confirmation chiffrée.

1. `AssetFormSheet.save()`, cas `.edit` : quand `edit.updates?.separatedFromBudget` est posé, lire le calcul à blanc ; `movementCount` 0 → enregistrer comme aujourd'hui (CA8) ; sinon présenter `ImpactConfirmSheet` (message de la tâche 2, avec `defaultAccountWarning` en dernier, CA5) ; `primary` enregistre puis ferme (CA2), annuler ramène à la feuille (CA1) ; échec → `errorMessage`.
2. Le déroulé (annuler reste dans la feuille, confirmer enregistre) se prouve au simulateur : la feuille n'a pas de vue-modèle testable et les textes sont couverts par la tâche 2.

### `4)` La suppression d'un compte séparé

> Supprimer un compte séparé qui a des mouvements annonce leur retour et propose d'archiver.

1. `NetWorthView` : « Supprimer » sur un compte séparé lit d'abord `budgetImpact(id:, separatedFromBudget: false)` (comme `DeleteMonthMenu.loadImpact`) ; `movementCount` > 0 → `ImpactConfirmSheet` (annonce de CA4 puis la phrase d'historique ; `primary` « Supprimer » destructif ; `secondary` « Archiver plutôt » pour un compte actif, qui appelle `store.setArchived(id:, true)`) ; sinon le `confirmationDialog` d'aujourd'hui.
2. Après la suppression ou l'archivage : `userSettingsStore.forceRefresh()` comme aujourd'hui.

### `5)` Relire le budget après un changement de côté

> L'Accueil, le détail du mois et le modèle montrent le nouveau report.

1. `AssetStore.onBudgetDataMutation`, appelé après un `save` qui a changé `separatedFromBudget` et après toute suppression d'un compte (ses mouvements perdent leur compte, comme le web le fait déjà).
2. `PulpeApp+StoreWiring.swift` : le relier comme `savingsGoalStore.onBudgetDataMutation` (`currentMonthStore`, `budgetListStore`, `dashboardStore` invalidés, `BudgetDetailCache.shared.invalidateAll()`) ; `PulpeApp.swift` passe `assetStore`.
3. Vérifier si `TemplateDetailsView` et les autres lecteurs de lignes de modèle relisent à l'ouverture ; sinon les invalider aussi (CA6).
4. `AssetStoreTests` : le rappel part après un changement de réglage et après une suppression, pas après un renommage.

### `6)` Le parcours au simulateur

> Le ticket se rejoue sur iOS contre l'API locale.

1. `xcodegen generate --use-cache` pour les fichiers nouveaux ; rejouer CA1 à CA6, CA8 à CA10 au simulateur `Pulpe Tests`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <dossier dédié> -only-testing:PulpeTests/AssetCodableTests -only-testing:PulpeTests/AssetServiceTests CODE_SIGNING_ALLOWED=NO` vert, nombre de tests exécutés lu et non nul. |
| 2 | Même commande sur `PulpeTests/AssetBudgetImpactWordingTests` : les huit cas, dont « 14 mouvements de septembre 2025 à novembre » et « Ton disponible d'avril ». |
| 3 | Au simulateur : CA1 (annuler ne ferme pas la feuille et n'envoie rien), CA2, CA4, CA5, CA8 vus. |
| 4 | Au simulateur : CA10 (annonce, « Archiver plutôt » archive, « Supprimer » supprime), compte séparé sans mouvement (dialogue d'aujourd'hui). |
| 5 | `PulpeTests/AssetStoreTests` vert ; après CA2, l'Accueil affiche 6’000 et le report 0 sans relancer l'app ; le modèle montre la section (CA6). |
| 6 | `xcodebuild build -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' CODE_SIGNING_ALLOWED=NO` vert, widget compris ; chaque CA rejoué noté. |
