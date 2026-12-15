---
status: pending
---

# Instruction: « Noter une dépense » attend le déverrouillage

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── docs/
│   └── SCENARIOS.md ✏️
└── ios/
    ├── Pulpe/
    │   └── App/
    │       ├── AppState+SessionReset.swift ✏️
    │       ├── PulpeApp.swift ✏️
    │       └── RootViewModifiers.swift ✏️
    └── PulpeTests/
        └── App/
            └── AppStateProtectedDeepLinkTests.swift ✅
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | `AppState` authentifié par code PIN, horloge injectée (`nowProvider`), Face ID désactivé, comme `AppStateBackgroundLockTests` | `authState == .authenticated` | system |
| Happy path   | Aucun passage en arrière-plan, lire `canOpenProtectedDeepLink` | `true` : la feuille s'ouvre tout de suite | system |
| Edge case    | Arrière-plan puis horloge à +29 s (sous le délai de grâce), avant le retour en avant-plan | `true` : pas de verrou, la feuille s'ouvre | system |
| Edge case    | Arrière-plan puis horloge à +30 s, avant `prepareForForeground` (le lien arrive avant le verrou) | `false` : le lien attend | system |
| Edge case    | `prepareForForeground` après +30 s, restauration en cours | `false` tant que `isRestoringSession` est vrai | system |
| Edge case    | +30 s puis `handleEnterForeground` sans Face ID, puis `completePinEntry` | `false` sur l'écran du code PIN, `true` une fois le code saisi | system |
| Edge case    | `authState` non authentifié (`.loading`, `.needsPinEntry`) | `false` | system |
| Happy path   | Simulateur, compte démo : app en arrière-plan plus de 30 s, tap sur « + » du widget | L'écran du code PIN s'affiche seul ; après le code 1234, la feuille « Nouvelle dépense » s'ouvre | system |
| Happy path   | Simulateur : app en arrière-plan moins de 30 s, tap sur « + » | La feuille s'ouvre directement | system |
| Teardown     | Fermer la feuille sans enregistrer | Aucune dépense créée sur le compte démo | system |

## Tasks to do

### `1)` Tests de la porte d'ouverture

> Épingler quand un lien protégé (ajout, ouverture d'un mois) peut s'ouvrir, avant de toucher au code.

1. Créer `AppStateProtectedDeepLinkTests` sur le modèle de `AppStateBackgroundLockTests` (même `MockPostAuthResolver`, `AtomicProperty` d'horloge), un test par ligne du Test Scope « system » ci-dessus.

### `2)` Porte d'ouverture des liens protégés

> Un lien du widget ne s'ouvre que quand l'app est réellement déverrouillée.

1. Ajouter à `AppState` (dans `AppState+SessionReset.swift`, à côté de `prepareForForeground`) `canOpenProtectedDeepLink` : authentifié, pas de restauration en cours, et `sessionLifecycleCoordinator.isBackgroundLockRequired` faux.
2. Dans `PulpeApp.handlePendingDeepLink`, remplacer `guard appState.authState == .authenticated` par cette porte pour `.addExpense` et `.viewBudget`.
3. Dans `RootViewLifecycle` (`RootViewModifiers.swift`), rappeler `onPendingDeepLink()` quand `appState.isRestoringSession` change, pour ouvrir le lien en attente après un déverrouillage Face ID qui ne change pas `authState`.

### `3)` Scénario documenté

> Garder la règle lisible pour la recette.

1. Ajouter à `docs/SCENARIOS.md`, près du § 12.23, le scénario « Noter une dépense depuis le widget après le verrou » (code PIN d'abord, feuille ensuite).

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | `AppStateProtectedDeepLinkTests` échoue sur `main` (la porte n'existe pas) puis passe ; le nombre de tests exécutés est supérieur à zéro. |
| 2 | Dans le simulateur, après plus de 30 s en arrière-plan, le « + » du widget montre l'écran du code PIN sans feuille par-dessus, puis la feuille « Nouvelle dépense » après le code ; `AppStateBackgroundLockTests` et `SessionLifecycleCoordinatorTests` restent verts. |
| 3 | `docs/SCENARIOS.md` décrit le parcours code PIN puis feuille. |
