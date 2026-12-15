---
status: pending
---

# Instruction: Phase 7 — iOS : mêmes critères, cadre `StepGuide` avec swipe, coches réversibles, contenus, menu d'un compte

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Resources/
    │   │   └── Localizable.xcstrings ✏️
    │   ├── Shared/
    │   │   └── Components/
    │   │       ├── StepDots.swift ✏️
    │   │       └── StepGuide.swift ✅
    │   └── Features/
    │       ├── CurrentMonth/
    │       │   └── Reconciliation/
    │       │       ├── ReconcileAccountsFlow.swift ✏️
    │       │       ├── ReconcileAccountsFlow+Comparison.swift ✏️
    │       │       ├── ReconcileAccountsSheet.swift ✏️
    │       │       ├── ReconcileAccountsSheet+AccountLink.swift ✏️
    │       │       ├── ReconcileCompareStepView.swift ✏️
    │       │       ├── ReconcileGuideContent.swift ✏️
    │       │       └── ReconcileGuideView.swift ✏️
    │       └── NetWorth/
    │           ├── DefaultAccountSheet.swift ✅
    │           ├── NetWorthAssetRow.swift ✏️
    │           ├── NetWorthView.swift ✏️
    │           ├── Intro/
    │           │   ├── NetWorthIntroContent.swift ✏️
    │           │   ├── NetWorthIntroScene.swift ✏️
    │           │   └── NetWorthIntroSheet.swift ✏️
    │           └── SeparatedGuide/
    │               ├── SeparatedGuideContent.swift ✏️
    │               ├── SeparatedGuideScene.swift ✏️
    │               └── SeparatedGuideSheet.swift ✏️
    └── PulpeTests/
        ├── Shared/
        │   └── Components/
        │       └── StepGuideTests.swift ✅
        └── Features/
            ├── CurrentMonth/
            │   ├── ReconcileComparisonTests.swift ✏️
            │   └── ReconcileGuideTests.swift ✏️
            └── NetWorth/
                ├── DefaultAccountSheetTests.swift ✅
                ├── NetWorthAssetRowTests.swift ✏️
                ├── NetWorthDefaultAccountTests.swift ✏️
                ├── NetWorthIntroContentTests.swift ✏️
                └── SeparatedGuideTests.swift ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Web validé par Maxime (phase 6) ; `xcodegen generate --use-cache` après création des fichiers ; simulateur « Pulpe Tests » pour les tests, simulateur ouvert dans le panneau pour le jeu réel, compte de test staging | app iOS locale lancée sur le compte de test | system |
| Happy path | Comparaison : cocher, décocher, écart 0, « Continuer » / « C'est bon, pareil des deux côtés », ligne d'un mois précédent | CA5 à CA12 comme sur le web | system |
| Happy path | Les 3 guides : bouton principal, Retour, Rejouer, swipe gauche / droite | CA14, CA15, CA16, CA19 ; nouveaux contenus CA20 à CA25 | system |
| Happy path | Mon patrimoine : « Utiliser par défaut… », badge, sous-textes, Archiver puis Annuler | CA28 à CA32 | system |
| Edge case | « Réduire les animations » activé | Rejouer absent, scènes et mini fenêtre à l'état final, y compris la feuille Patrimoine (son animation `NetWorthIntroSheet.swift:71` n'est pas soumise au réglage aujourd'hui) | system |
| Edge case | Swipe vers la droite sur la scène 1 | rien ne se passe (CA19) | system |
| Edge case | VoiceOver | « Étape N sur M », état coché des lignes et du choix « J'ai / Je dois », badge nommé | system |
| Edge case | Simulateur « iPhone 17 » avec la plus grande taille de texte d'accessibilité (aucun simulateur de la taille d'un iPhone SE n'est installé ; n'en créer un avec `xcrun simctl create` que si Maxime le demande) | aucun texte coupé dans les guides (CA18) | system |
| Teardown | Remettre le compte de test dans son état de départ ; drapeaux « déjà vu » des guides effacés (`ReconcileGuideGate`, `hasSeenReconcileGuide`) | état d'avant | system |

## Tasks to do

### `1)` Coche réversible sans saut automatique (CA5 à CA12)

> La comparaison iOS garde les lignes touchées, se décoche et ne change d'écran que sur un bouton.

1. `ReconcileAccountsFlow.swift` : `onList` (vrai dès que l'écran calculé est `.suggestions`, remis à faux par le rejet et le retour à l'étape 1) et lignes touchées avec leur index ; `checkedSuggestions` (ligne 288) ne retient que les lignes touchées et leur place, l'état coché se lit dans `CurrentMonthStore` (sauf mois précédent : dernière écriture réussie, comme sur le web) ; ajouter `uncheck(_:)` symétrique de `check` (ligne 300).
2. `ReconcileAccountsSheet.swift:5-41` : la décoche passe par la même bascule (`CurrentMonthStore`, `TransactionService.toggleCheck` / `BudgetLineService.toggleCheck` pour un mois précédent) ; un refus rend l'état d'avant et montre le toast d'erreur existant.
3. `ReconcileAccountsFlow+Comparison.swift:98-147` : passer `onList` au jumeau `comparisonScreen` (déjà changé en phase 2) et construire la liste avec la même règle que `suggestionList` du web (place gardée, état réel) ; `closesToCheckList` (ligne 288) ne referme plus la liste « Voir les autres » tant que `onList`.
4. `ReconcileCompareStepView.swift:241-253` : une ligne cochée reste (retirer le comportement « A checked row leaves », ligne 201), `PointCircle` affiche l'état réel et décoche au tap, trait `.isSelected` pour VoiceOver, focus gardé ; bouton « Continuer » / « C'est bon, pareil des deux côtés » selon Q1.
5. Tests `ReconcileComparisonTests.swift` : adapter `comparison_checksWalkTheGapToMatched` et `closesToCheckList_onceMatched`, ajouter décoche, écran fixe, bouton explicite vers chaque écran, refus, mois précédent ; garder `check_refusedOrPending_changesNothing`.

### `2)` Choix « J'ai / Je dois » (CA2, CA3)

> Le choix d'une ligne libre reste le `SegmentedPicker` de l'app, lisible et annoncé.

1. Vérifier `ReconcileAccountsSheet+AccountLink.swift:134-140` (`SegmentedPicker(selection: row.isOwed, options: [false, true])`) en clair et sombre et à VoiceOver ; ne changer que ce qui manque (trait sélectionné annoncé, contraste ≥ 4.5:1 via `DesignTokens`).

### `3)` Cadre `StepGuide` avec swipe et passage des 3 guides (CA14 à CA19)

> Un composant partagé porte Retour, points, bouton principal, Passer, Rejouer et le swipe, pour les 3 guides.

1. Créer `ios/Pulpe/Shared/Components/StepGuide.swift` : vue générique (scène et texte en `@ViewBuilder` par étape, `step` en `Binding`, libellés du bouton principal et de la sortie fournis par le guide), scène reconstruite par `.id` à chaque étape et à chaque « Rejouer », bouton « Rejouer l'animation » (`arrow.counterclockwise`, libellé accessible) affiché une fois la durée de la scène écoulée (le guide la donne), jamais si `accessibilityReduceMotion` ; « Retour » à partir de l'étape 2 ; `StepDots` avec « Étape N sur M » en libellé accessible ; swipe par `HorizontalPanGesture` (`ios/Pulpe/Shared/Components/HorizontalPanGesture.swift`), jamais `DragGesture`, qui tue le défilement du `ScrollView` où vivent les 3 guides (`ReconcileGuideView.swift:35`, `NetWorthIntroSheet.swift:43`, `SeparatedGuideSheet.swift:30`) : gauche = suivante, droite = précédente, rien sur l'étape 1.
2. Logique de navigation (suivante, précédente, issue d'un swipe, visibilité de Retour et de Rejouer) dans un type pur testé par `ios/PulpeTests/Shared/Components/StepGuideTests.swift` ; casser une fois la règle « rien sur l'étape 1 » pour voir le test échouer.
3. `ReconcileGuideView.swift` (`primaryTapped`, ligne 108 ; « Passer » en barre d'outils, ligne 76), `NetWorthIntroSheet.swift` (« Plus tard », ligne 24 ; animation ligne 71 soumise à Réduire les animations) et `SeparatedGuideSheet.swift` (« Passer », ligne 65) passent sur `StepGuide` ; leurs `ReconcileGuideTimeline` / `IntroTimeline` / `SeparatedGuideTimeline` donnent la durée de scène.
4. Tests existants gardés verts et adaptés : `ReconcileGuideTests.swift` (`threeScenesThenTheForm`, `reduceMotionDrawsSceneThreeAtItsEndState`, `firstOpeningEmitsViewedThenCompletedOnce`), `NetWorthIntroContentTests.swift`, `SeparatedGuideTests.swift`.

### `4)` Nouveaux contenus des guides (CA20 à CA25, CA27)

> Les guides iOS racontent la même histoire avec les mêmes chiffres que le web validé.

1. `ReconcileGuideContent.swift` (`ReconcileGuideSample`, ligne 71) et les trois scènes de `ReconcileGuideView.swift` (`CompareScene` :229, `TypeScene` :291, `CheckScene` :369) sur les scènes validées ; conseil CA23 sous « Combien as-tu aujourd'hui ? » dans l'étape 1. La scène 3 ajoute « Restaurant, pas encore sorti du compte » sous « Carte de crédit · Je dois 100 » (CA22).
2. `NetWorthIntroContent.swift` (`NetWorthIntroSample`, ligne 65) et `NetWorthIntroScene.swift` : CA24 et CA25 (deux comptes qui bougent, plus de fortune qui monte, légendes VoiceOver avec les montants). La slide 3 suit CA25 à jour (version du 2026-12-15) : ligne « Épargne » qui se coche, trait jusqu'à « Mon patrimoine » (« Soldes avant / après pointage »), puis fourche vers les deux cartes, deux cartes « Pris sur » / « Versée sur » avec − / + sur l'icône, soldes 4'000 → 3'000 et 1'000 → 2'000, étiquettes −1'000 (entourée d'un trait) et +1'000 sous les soldes. Partir du web : `net-worth-update-scene.ts`.
3. `SeparatedGuideContent.swift` (`SeparatedGuideSample`, ligne 69) : montants validés en phase 1 (disponible 4'000, compte commun 3'000, loyer 2'000, part 1'000) et scène 2 avec le loyer en ligne dans la carte du compte commun, comme le web.
4. Tests de contenu : `ReconcileGuideTests.swift` (sample et enchaînement), `NetWorthIntroContentTests.swift`, `SeparatedGuideTests.swift`.
5. Vocabulaire : les textes de la comparaison et des guides disent « pointer » (« Déjà pointé », « Pointe les dépenses… », « Voir les N autres à pointer »…), jamais « cocher », dans `Localizable.xcstrings` ; voir la liste « Retours du test de la preview web » du plan.

### `5)` Menu d'un compte (CA28 à CA32)

> Le menu iOS d'un compte explique le compte par défaut, Archiver et Supprimer, avec annulation.

1. Créer `ios/Pulpe/Features/NetWorth/DefaultAccountSheet.swift` : mini fenêtre « Ajouter une dépense » animée (« Description » déjà remplie avec « Courses », puis « Payé depuis » se remplit puis s'entoure, état final sous Réduire les animations), texte de CA29, boutons selon le mode (choisir / retirer) ; tests du contenu et du mode dans `DefaultAccountSheetTests.swift`.
2. `NetWorthAssetRow.swift` : `rowMenuEntries` (ligne 24) et `menu()` (ligne 154) proposent « Utiliser par défaut… » sans étoile et sans « Ne plus utiliser par défaut » (lignes 178-182) ; sous-titres de CA31 sous « Archiver » et « Supprimer » (sous-titre de `Button` dans `Menu`) ; badge « Par défaut » (`PulpeChip`, lignes 110-114) en bouton nommé qui ouvre la feuille en mode retrait.
3. `NetWorthView.swift:256-278` : choisir / retirer après confirmation (`UserSettingsStore.setDefaultAccount`, optimiste avec retour arrière) ; après « Archiver », `toastManager.showWithUndo` (`ToastManager.swift:103`) « {nom} est dans les archives. » dont l'annulation appelle `store.setArchived(id:false)` puis, si le compte était par défaut, `setDefaultAccount` ; passer un `undoAccessibilityLabel` propre (« Annuler l'archivage », nouvelle chaîne) au lieu du défaut « Annuler la suppression » (`ToastManager.swift:61`), et un `onFinishedWithoutUndo` vide (paramètre requis).
4. Tests : `NetWorthAssetRowTests.swift` (`ca12_menuKeepsItsEntries` adapté), `NetWorthDefaultAccountTests.swift` (`ca47_menuTitle`, `ca47_toggle` adaptés, badge, confirmation), annulation de l'archivage.

### `6)` Textes, contrôles, jeu réel et commit

> L'iOS passe ses contrôles et chaque CA mobile est joué dans le simulateur.

1. Tous les nouveaux textes dans `Localizable.xcstrings` (clé = texte français) avec `de`, `en`, `it` ; `pnpm test:lexicon` vert ; `slopcheck --strict` sur les textes FR propres à iOS s'il y en a.
2. `cd ios && xcodegen generate --use-cache`, puis `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -only-testing:PulpeTests/<Suite> CODE_SIGNING_ALLOWED=NO` pour chaque suite touchée, puis la suite `PulpeTests` entière ; lire le nombre de tests exécutés (> 0) ; `swiftlint lint --strict --quiet <fichiers touchés>`.
3. Casser une fois chaque nouvelle règle iOS (rien vers la droite sur l'étape 1, Rejouer en mouvement réduit, place gardée d'une ligne touchée, annulation de l'archivage qui rend le rôle par défaut) et voir un test échouer.
4. Jouer CA2, CA3, CA5 à CA12, CA14 à CA25, CA28 à CA33 dans le simulateur, clair et sombre, Réduire les animations, VoiceOver ; captures dans `.tmp/` ; séparer main / tests seuls / non vérifié.
5. Commit local unique, sans push : `feat(ios): coches réversibles, cadre des guides et menu d'un compte (PUL-398)`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | CA5 à CA12 sur iOS : ligne touchée gardée avec son état réel, décoche écrite, écran fixe sur la liste, bouton explicite vers l'écran calculé, refus qui rend l'état, mois précédent identique. |
| 2 | CA2, CA3 sur iOS : `SegmentedPicker` lisible en clair et sombre, état annoncé par VoiceOver. |
| 3 | CA14 à CA19 sur iOS : Retour dès l'étape 2, Rejouer après l'animation et jamais en mouvement réduit, « Étape N sur M », sortie gardée là où elle existait, swipe gauche / droite et rien vers la droite sur l'étape 1, aucun texte coupé. |
| 4 | CA20 à CA25 et CA27 sur iOS : mêmes titres, textes et montants que le web validé. |
| 5 | CA28 à CA32 sur iOS : « Utiliser par défaut… » et feuille animée, badge bouton qui retire, sous-textes exacts, toast avec « Annuler » qui désarchive et rend le rôle par défaut. |
| 6 | CA26 pour iOS, suites Swift vertes avec tests exécutés > 0, SwiftLint propre, CA joués dans le simulateur avec captures, un seul commit local. |
