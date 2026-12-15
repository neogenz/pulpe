---
status: pending
---

# Instruction: Pointer depuis le widget, intent exécuté dans l'app

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── docs/
│   └── ENCRYPTION.md ✏️
└── ios/
    ├── project.yml ✏️
    ├── Pulpe/
    │   ├── App/
    │   │   └── RootViewModifiers.swift ✏️
    │   └── Domain/
    │       └── Services/
    │           └── WidgetPointingService.swift ✅
    ├── PulpeTests/
    │   ├── Features/
    │   │   └── Widget/
    │   │       └── WidgetPointingTests.swift ✅
    │   └── Helpers/
    │       └── MockBudgetLineService.swift ✏️
    └── PulpeWidget/
        ├── Intents/
        │   └── PointItemIntent.swift ✅
        └── Models/
            └── BudgetWidgetData.swift ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Cache de widget avec 3 lignes à pointer, compteur 22 ; services de pointage simulés | Cache prêt | system |
| Happy path   | Pointer une prévision via `WidgetPointingService` | `BudgetLineService.toggleCheck` appelé une fois ; la ligne passe `isChecked`, compteur 21, cache enregistré, minuterie du widget `CurrentMonthWidget` rechargée, notification d'invalidation publiée | system |
| Happy path   | Pointer un mouvement | `TransactionService.toggleCheck` appelé, même mise à jour du cache | system |
| Edge case    | Retaper une ligne déjà cochée | Ligne décochée, compteur 22 | system |
| Edge case    | Le serveur répond en erreur | Cache inchangé, l'intent lève l'erreur (le widget garde la ligne non cochée) | system |
| Edge case    | Identifiant absent du cache (synchronisé entre-temps) | Cache inchangé, pas de plantage | system |
| Edge case    | Aucune session persistée (déconnecté) | Aucun appel réseau, cache inchangé | system |
| Edge case    | Aucune clé client dans le trousseau (dernier démarrage arrêté à l'écran du code PIN) | Aucun appel réseau, cache inchangé | system |
| Happy path   | Simulateur, compte démo : tap sur le cercle de « Loyer » dans le widget | Le cercle devient vert coché ; dans l'app, « Loyer » est pointé dans « À pointer » et dans le détail du budget | system |
| Edge case    | Simulateur : app terminée (`xcrun simctl terminate`), tap sur le cercle d'une ligne | La ligne est pointée côté serveur, visible à l'ouverture suivante de l'app | system |
| Teardown     | Retaper le cercle de « Loyer » | « Loyer » redevient à pointer, compte démo revenu à l'état initial | system |

## Tasks to do

### `1)` Intent de pointage

> Un tap sur un cercle du widget pointe la ligne, toujours dans le processus de l'app.

1. Créer `PulpeWidget/Intents/PointItemIntent.swift` : `LiveActivityIntent` avec deux paramètres (identifiant, origine prévision ou mouvement), `openAppWhenRun = false`, `isDiscoverable = false`, `authenticationPolicy = .requiresAuthentication`, titre localisé.
2. Le corps de `perform()` appelle `WidgetPointingService` dans l'app ; il est exclu de l'extension par la condition `WIDGET_EXTENSION`, où il ne s'exécute jamais.
3. Dans `project.yml`, ajouter `PulpeWidget/Intents` aux sources de l'app et `SWIFT_ACTIVE_COMPILATION_CONDITIONS: $(inherited) WIDGET_EXTENSION` à la cible widget, puis `xcodegen generate --use-cache`.

### `2)` Service de pointage

> Pointer côté serveur, puis corriger le cache sans relire tout le budget.

1. Créer `WidgetPointingService` (app seulement) : vérifier la session persistée (`AuthService.shared.hasPersistedSession()`) et la clé client (`ClientKeyManager.resolveClientKey() != nil`), appeler `toggleCheck` du service qui correspond, appliquer le résultat au cache, enregistrer, recharger `CurrentMonthWidget`, publier une notification d'invalidation. La vérification d'accès et le rechargement du widget sont injectés (valeurs réelles par défaut) pour être testables.
2. Ajouter à `WidgetDataCache` une fonction pure qui applique un état pointé à une ligne et ajuste `toPointCount`.
3. Dans `RootViewModifiers.swift`, à côté des notifications déjà observées, invalider le cache de `CurrentMonthStore` et `BudgetDetailCache.shared.invalidateAll()` à la réception de cette notification.

### `3)` Tests et documentation

> Verrouiller la mise à jour du cache et dire le risque accepté.

1. Créer `WidgetPointingTests` avec les cas « system » du Test Scope (`BudgetLineServicing` et `TransactionServicing` injectés ; `MockTransactionService` sert tel quel, `MockBudgetLineService` gagne la liste des identifiants pointés et une erreur facultative sur `toggleCheck`).
2. Compléter `docs/ENCRYPTION.md` § « Widget (risque accepté) » : noms et montants des prochaines lignes en clair dans le groupe d'app, pointage depuis le widget avec la clé du trousseau sans code PIN, iPhone déverrouillé.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | L'app et l'extension compilent ; l'intent n'apparaît pas dans Raccourcis ; le corps réseau n'est pas compilé dans l'extension. |
| 2 | Dans le simulateur, taper le cercle de « Loyer » le pointe dans l'app (page « À pointer » rechargée), retaper le dépointe. |
| 3 | `WidgetPointingTests` passe, échoue si l'on retire l'ajustement du compteur ; `docs/ENCRYPTION.md` décrit le nouveau périmètre. |
