---
status: pending
---

# Instruction: Phase 8 — Android : mêmes critères, cadre `StepGuide` avec swipe, coches réversibles, contenus, menu d'un compte

## Architecture projection

```txt
.
└── android/
    └── src/
        ├── core/
        │   ├── i18n/
        │   │   └── catalogs/
        │   │       ├── fr.json ✏️
        │   │       ├── en.json ✏️
        │   │       ├── de.json ✏️
        │   │       └── it.json ✏️
        │   └── ui/
        │       ├── step-guide.tsx ✅
        │       └── step-guide.spec.tsx ✅
        └── features/
            ├── current-month/
            │   ├── reconcile-guide.ts ✏️
            │   ├── reconcile-guide.spec.ts ✏️
            │   ├── reconciliation.ts ✏️
            │   ├── reconciliation.spec.ts ✏️
            │   └── components/
            │       ├── reconcile-accounts-sheet.tsx ✏️
            │       ├── reconcile-accounts-sheet.spec.tsx ✏️
            │       ├── reconcile-compare-step.tsx ✏️
            │       ├── reconcile-compare-step.spec.tsx ✏️
            │       ├── reconcile-guide-page.tsx ✏️
            │       ├── reconcile-guide-page.spec.tsx ✏️
            │       └── reconcile-linked-account-row.tsx ✏️
            └── net-worth/
                ├── net-worth-intro.ts ✏️
                ├── net-worth-intro.spec.ts ✏️
                ├── separated-guide.ts ✏️
                ├── separated-guide.spec.ts ✏️
                └── components/
                    ├── asset-group-card.tsx ✏️
                    ├── default-account-dialog.tsx ✅
                    ├── default-account-dialog.spec.tsx ✅
                    ├── net-worth-default-account.spec.tsx ✏️
                    ├── net-worth-intro-sheet.tsx ✏️
                    ├── net-worth-intro-sheet.spec.tsx ✏️
                    ├── net-worth-rows.spec.tsx ✏️
                    ├── separated-guide-sheet.tsx ✏️
                    └── separated-guide-sheet.spec.tsx ✏️
```

Aussi modifié, hors de l'arbre parce que le vérificateur du plan refuse les parenthèses des groupes de routes Expo : `android/src/app/(main)/(tabs)/(net-worth)/net-worth.tsx` ✏️.

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Web validé par Maxime (phase 6) ; `pnpm build:shared` (Android importe `comparisonScreen` de `pulpe-shared`) ; émulateur Android, compte de test staging | app Android locale lancée (`pnpm dev:android`, voir `android/README.md`) | system |
| Happy path | Comparaison : cocher, décocher, écart 0, « Continuer » / « C'est bon, pareil des deux côtés », ligne d'un mois précédent | CA5 à CA12 comme sur le web | system |
| Happy path | Les 3 guides : bouton principal, Retour, Rejouer, swipe gauche / droite | CA14, CA15, CA16, CA19 ; contenus CA20 à CA25 | system |
| Happy path | Mon patrimoine : « Utiliser par défaut… », badge, sous-textes, Archiver puis Annuler | CA28 à CA32 | system |
| Edge case | « Supprimer les animations » activé | Rejouer absent, scènes et mini fenêtre à l'état final (`useReducedMotion()`) | system |
| Edge case | Swipe vers la droite sur la scène 1 | rien (CA19) | system |
| Edge case | TalkBack | « Étape N sur M », état coché des lignes et du choix « J'ai / Je dois », badge nommé | system |
| Edge case | Plus petit AVD disponible (lancé par `$ANDROID_HOME/emulator/emulator`, hors du `PATH`), police agrandie | aucun texte coupé dans les guides (CA18) | system |
| Teardown | Compte de test remis dans son état de départ, drapeaux « déjà vu » des guides effacés | état d'avant | system |

## Tasks to do

### `1)` Coche réversible sans saut automatique (CA5 à CA12)

> La comparaison Android garde les lignes touchées, se décoche et ne change d'écran que sur un bouton.

1. `reconciliation.ts:118` (`buildComparison`) : entrées `touched` et `onList`, `onList` passé à `comparisonScreen` (ligne 266), liste construite avec la même règle que le web (place gardée, état réel lu dans les données de la requête) ; `reconciliation.spec.ts` couvre la règle.
2. `reconcile-accounts-sheet.tsx:563` (`check()`) : ajouter les lignes touchées, `onList`, et `uncheck()` par la même bascule `useToggleCheck(budgetId)` (`features/budgets/toggle-check-mutation.ts`, optimiste avec retour arrière) ; un refus rend l'état d'avant avec le message existant ; mois précédent identique.
3. `reconcile-compare-step.tsx:324-370` : ligne cochée gardée, `accessibilityState={{ checked }}`, focus TalkBack gardé sur la ligne (retirer le passage à la suggestion suivante) ; bouton « Continuer » / « C'est bon, pareil des deux côtés » selon Q1.
4. Tests : `reconcile-compare-step.spec.tsx` (adapter « hands the focus to the next suggestion once a check settles »), `reconcile-accounts-sheet.spec.tsx` (« checks each stored item by id… » ligne 1078, décoche, écran fixe, bouton vers chaque écran, refus, mois précédent) ; garder le test du double tap.

### `2)` Choix « J'ai / Je dois » (CA2, CA3)

> Le choix d'une ligne libre reste le `SegmentedPicker` de l'app, lisible et annoncé.

1. Vérifier `reconcile-linked-account-row.tsx:121-131` (`SegmentedPicker<RowSide> isOnCard`) en clair et sombre et avec TalkBack ; ne changer que ce qui manque (état sélectionné annoncé, contraste ≥ 4.5:1).

### `3)` Cadre `StepGuide` avec swipe et passage des 3 guides (CA14 à CA19)

> Un composant partagé porte Retour, points, bouton principal, Passer, Rejouer et le swipe, pour les 3 guides.

1. Créer `android/src/core/ui/step-guide.tsx` : scène et texte rendus par étape avec une `key` qui change à chaque étape et à chaque « Rejouer », bouton « Rejouer l'animation » (libellé accessible) après la durée de scène donnée par le guide, jamais sous `useReducedMotion()` ; « Retour » dès l'étape 2 ; `StepDots` (`core/ui/step-dots.tsx:15`) avec « Étape N sur M » ; swipe par `Gesture.Pan` de `react-native-gesture-handler` (`android/package.json:60`, `~2.32.0` ; aucune nouvelle dépendance) : gauche = suivante, droite = précédente, rien sur l'étape 1. Les guides vivent dans `FormModal`, un `Modal` React Native (`core/ui/sheet.tsx:185`), alors que le seul `GestureHandlerRootView` est dans `app/_layout.tsx:121` : envelopper le cadre dans son propre `GestureHandlerRootView` et prouver le swipe sur l'émulateur, pas seulement en test.
2. `step-guide.spec.tsx` : navigation, Retour, Rejouer, mouvement réduit, libellé des points, issue d'un swipe (logique pure exportée et testée) ; casser une fois « rien sur l'étape 1 ».
3. `reconcile-guide-page.tsx` (hook `useReconcileGuidePage` ligne 56, « Passer » `skipAction` ligne 108, `key={scene}` ligne 123), `net-worth-intro-sheet.tsx` (pas de « Passer », fin par ✕ / retour / fond, docstring lignes 56-58 ; garder ce comportement) et `separated-guide-sheet.tsx` (« Passer » `headerAction` ligne 96) passent sur `StepGuide`.
4. Tests adaptés et verts : `reconcile-guide-page.spec.tsx`, `net-worth-intro-sheet.spec.tsx`, `separated-guide-sheet.spec.tsx`, `reconcile-accounts-sheet.spec.tsx` (`describe("guide")` ligne 533), `net-worth-screen-intro.spec.tsx`.

### `4)` Nouveaux contenus des guides (CA20 à CA25, CA27)

> Les guides Android racontent la même histoire avec les mêmes chiffres que le web validé.

1. `reconcile-guide.ts` (`GUIDE_SCENES`, `GUIDE_SAMPLE`, `guideGap`, lignes 6-22) et les scènes de `reconcile-guide-page.tsx` (`CompareScene` :293, `TypeScene` :339, `CheckScene` :425) ; conseil CA23 dans l'étape 1 de `reconcile-accounts-sheet.tsx`. La scène 3 ajoute « Restaurant, pas encore sorti du compte » sous « Carte de crédit · Je dois 100 » (CA22).
2. `net-worth-intro.ts` et `net-worth-intro-sheet.tsx` : CA24 et CA25 (`countAt` est aussi importé par `reconcile-guide-page.tsx` : garder son export). La slide 3 suit CA25 à jour (version du 2026-12-15) : ligne « Épargne » qui se coche, trait jusqu'à « Mon patrimoine » (« Soldes avant / après pointage »), puis fourche vers les deux cartes, deux cartes « Pris sur » / « Versée sur » avec − / + sur l'icône, soldes 4'000 → 3'000 et 1'000 → 2'000, étiquettes −1'000 (entourée d'un trait) et +1'000 sous les soldes. Partir du web : `net-worth-update-scene.ts`.
3. `separated-guide.ts` : montants validés en phase 1 (disponible 4'000, compte commun 3'000, loyer 2'000, part 1'000) et scène 2 avec le loyer en ligne dans la carte du compte commun, comme le web.
4. Tests : `reconcile-guide.spec.ts`, `net-worth-intro.spec.ts`, `separated-guide.spec.ts` et les specs des feuilles.
5. Vocabulaire : les textes de la comparaison et des guides disent « pointer » (« Déjà pointé », « Pointe les dépenses… », « Voir les N autres à pointer »…), jamais « cocher », dans les catalogues `android/src/core/i18n/catalogs` ; voir la liste « Retours du test de la preview web » du plan.

### `5)` Menu d'un compte (CA28 à CA32)

> Le menu Android d'un compte explique le compte par défaut, Archiver et Supprimer, avec annulation.

1. Créer `features/net-worth/components/default-account-dialog.tsx` (même contenu que le web : mini fenêtre animée avec « Description » remplie (« Courses ») puis « Payé depuis », texte de CA29, boutons selon le mode, état final sous `useReducedMotion()`) et `default-account-dialog.spec.tsx`.
2. `asset-group-card.tsx` : `Menu.Item` (lignes 285-344) avec « Utiliser par défaut… » sans `star-outline` / `star-off-outline` ni « Ne plus utiliser par défaut » (lignes 305-326) ; sous-textes de CA31 sous « Archiver » et « Supprimer » ; badge `netWorth.account.defaultBadge` (ligne 195) en bouton nommé qui ouvre le dialogue en mode retrait.
3. `src/app/(main)/(tabs)/(net-worth)/net-worth.tsx:101-124` : choisir / retirer après confirmation (`useUpdateUserSettings`) ; après Archiver, `Notice` (`core/ui/notice.tsx`, `Snackbar` de Paper, prop `action`) « {nom} est dans les archives. » avec « Annuler » qui désarchive (`useUpdateAsset`, `archived: false`) puis rend le compte par défaut s'il l'était, sur le modèle de `features/transactions/use-transaction-removal.ts`.
4. Tests : `net-worth-default-account.spec.tsx` (CA47 et CA35 adaptés, badge, confirmation, annulation), `net-worth-rows.spec.tsx` (entrées du menu, sous-textes).

### `6)` Textes, contrôles, jeu réel et commit

> L'Android passe ses contrôles et chaque CA mobile est joué sur l'émulateur.

1. Nouveaux textes dans `android/src/core/i18n/catalogs/{fr,en,de,it}.json`, `catalog-parity.spec.ts` vert, `pnpm test:lexicon` vert, `slopcheck --strict` sur les textes FR propres à Android s'il y en a.
2. `pnpm build:shared`, `pnpm --filter pulpe-android test`, `pnpm --filter pulpe-android quality`, `pnpm deps:check`.
3. Casser une fois chaque nouvelle règle Android (rien vers la droite sur l'étape 1, Rejouer en mouvement réduit, place gardée d'une ligne touchée, annulation de l'archivage) et voir un test échouer.
4. Jouer CA2, CA3, CA5 à CA12, CA14 à CA25, CA28 à CA33 sur l'émulateur, clair et sombre, animations supprimées, TalkBack ; captures dans `.tmp/` ; séparer main / tests seuls / non vérifié.
5. Commit local unique, sans push : `feat(android): coches réversibles, cadre des guides et menu d'un compte (PUL-398)`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | CA5 à CA12 sur Android : ligne touchée gardée avec son état réel, décoche écrite, écran fixe sur la liste, bouton explicite vers l'écran calculé, refus qui rend l'état, mois précédent identique. |
| 2 | CA2, CA3 sur Android : `SegmentedPicker` lisible en clair et sombre, état annoncé par TalkBack. |
| 3 | CA14 à CA19 sur Android : Retour dès l'étape 2, Rejouer après l'animation et jamais en mouvement réduit, « Étape N sur M », sortie gardée là où elle existait, swipe gauche / droite et rien vers la droite sur l'étape 1, aucun texte coupé. |
| 4 | CA20 à CA25 et CA27 sur Android : mêmes titres, textes et montants que le web validé. |
| 5 | CA28 à CA32 sur Android : « Utiliser par défaut… » et dialogue animé, badge bouton qui retire, sous-textes exacts, message avec « Annuler » qui désarchive et rend le rôle par défaut. |
| 6 | CA26 pour Android, tests Jest et `quality` verts, CA joués sur l'émulateur avec captures, un seul commit local. |
