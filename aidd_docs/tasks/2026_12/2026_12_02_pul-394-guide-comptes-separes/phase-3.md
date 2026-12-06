---
status: implemented
---

# Instruction: Couche C : iOS (guide, lien, message de la comparaison, sous-titre du virement)

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Resources/Localizable.xcstrings ✏️
    │   └── Features/
    │       ├── NetWorth/
    │       │   ├── AssetFormSheet.swift ✏️
    │       │   ├── TransferFormSheet.swift ✏️
    │       │   └── SeparatedGuide/
    │       │       ├── SeparatedGuideContent.swift ✅
    │       │       ├── SeparatedGuideSheet.swift ✅
    │       │       └── SeparatedGuideScene.swift ✅
    │       └── CurrentMonth/Reconciliation/
    │           ├── ReconcileValuesNotice.swift ✅
    │           ├── ReconcileAccountsFlow.swift ✏️
    │           ├── ReconcileAccountsSheet.swift ✏️
    │           └── ReconcileCompareStepView.swift ✏️
    └── PulpeTests/Features/
        ├── NetWorth/SeparatedGuideTests.swift ✅
        └── CurrentMonth/ReconcileValuesNoticeTests.swift ✅
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Swift Testing, simulateur `Pulpe Tests`, `UserDefaults` neufs par test (suite nommée) ; jeu d'essai du ticket dans `ReconcileAccountsFlowTestHelpers` | suites prêtes | cli |
| Happy path | `SeparatedGuideSample` | 1 600, 1 500, 3 100 à partir de 3 000, 4 000, 2 400, 1 500 | cli |
| Happy path | Session : ouverture puis « Compris », ouverture puis « Passer » et disparition | `viewed { source }` puis une seule fin, `completed` ou `skipped`, avec `source` seulement | cli |
| Happy path | Réglage passé sur non dans le formulaire, première fois (CA1) | feuille du guide par-dessus le formulaire, `source: auto`, rien d'enregistré | system |
| Happy path | Première comparaison terminée avec Compte courant suivi (CA8) | page du message avec « Compris » à la place du formulaire ; le suivi s'écrit à la disparition, une fois | system |
| Edge case  | Porte du guide : déjà vu, repasser sur oui, valeur de départ sur non (CA6) | pas d'ouverture d'elle-même ; le lien ouvre en `help` | cli |
| Edge case  | Mouvements réduits (CA7) | chaque scène réglée dès la première image (`SeparatedGuideTimeline`) | cli |
| Edge case  | Porte du message : déjà vu, comptes non lus, aucun compte suivi, un compte suivi (CA8) | `none`, `none`, `mark`, `show` ; `followedBefore` reste la réponse de l'ouverture | cli |
| Edge case  | Sans compte par défaut (CA8) ; ligne « Création de … » (CA9) | texte sans compte par défaut ; pas de sous-titre | system |
| Teardown   | Fin des suites | suites `UserDefaults` supprimées | cli |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Formulaire du compte                      │
│     [ Compter dans mon budget du mois   ◯ ]   │
│     Les mouvements de ce compte restent …     │
│ (2) Comment ça marche ?                       │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (3)                                  Passer   │
│ (4) ┌──────────────────────────────────────┐ │
│     │ Disponible à dépenser          3 000 │ │
│     │ Compte commun [Séparé du budget]     │ │
│     │                              4 000   │ │
│     └──────────────────────────────────────┘ │
│ (5) De l'argent à suivre, pas à dépenser      │
│     Un compte commun, l'argent d'un chantier …│
│ (6) ● ━━ ○ ○                                  │
│     [              Suivant               ]    │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (7) Comparer avec mes comptes                 │
│     Je ne change plus la valeur de tes …      │
│     [              Compris               ]    │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (8) Noter un virement                         │
│     Note un virement déjà fait à ta banque. … │
│     [ Montant ]                               │
└──────────────────────────────────────────────┘
```

1. `countsInBudgetBlock` (`AssetFormSheet.swift:118-137`), inchangé sauf la liaison du réglage.
2. Lien sous les légendes, dans le même `VStack`, sur oui comme sur non ; zone de toucher de 44 pt (`swiftui-hit-areas.md`).
3. « Passer » en `.topBarTrailing` sur chaque scène, comme `ReconcileGuideView`.
4. Carte de l'exemple : `.accessibilityElement(children: .ignore)` et une phrase par scène ; badge `SeparatedBadge()` ; une figure qui bouge se lit « avant → après ».
5. Titre (`.isHeader`, focus d'accessibilité après « Suivant ») et phrase de la scène.
6. `StepDots(current:total:)` (lu « Étape N sur 3 ») et le bouton principal, « Suivant » puis « Compris ».
7. Page du message dans la feuille de la comparaison, après la fin, titre de la barre inchangé.
8. Sous-titre en premier élément du contenu de `SheetFormContainer`, sauf pour une ligne de création.

## Tasks to do

### `1)` Le contenu du guide, sa porte et sa session (CA2 à CA5)

> Les chiffres se calculent, une ouverture n'a qu'une fin, et l'appareil retient qu'il a vu le guide.

1. `SeparatedGuideContent.swift`, sur le modèle de `ReconcileGuideContent.swift` : `enum SeparatedGuideStep: Int, CaseIterable { case separate, spend, share }` avec `next` ; `enum SeparatedGuideSource: String, Identifiable { case auto, help }` ; `enum SeparatedGuideOutcome { case completed, skipped }` (événements `separatedAccountGuide*`, propriétés `["source": …]` seulement) ; `enum SeparatedGuideSample` (`available` 3 000, `account` 4 000, `rent` 2 400, `share` 1 500, puis `accountAfterRent`, `availableAfterShare`, `accountAfterShare` calculés).
2. `struct SeparatedGuideSession`, copie de `ReconcileGuideSession` (`ReconcileGuideContent.swift:40-65`) avec `send` injectable : `open()` envoie `viewed`, `finish(_:)` n'envoie que la première fin.
3. `enum SeparatedGuideGate { static let storageKey = "hasSeenSeparatedGuide"; static func opensByItself(hasSeen: Bool, isCounted: Bool) -> Bool }` (vrai seulement quand non vu et que le réglage vient de passer à faux) ; `struct SeparatedGuideTimeline(isPlaying:reduceMotion:)` interne, comme `ReconcileGuideTimeline`.

### `2)` La feuille et les scènes du guide (CA2 à CA5, CA7)

> Trois scènes animées, réglées d'emblée sous mouvements réduits, lues en une phrase chacune.

1. `SeparatedGuideSheet.swift`, sur le modèle de `ReconcileGuideView.swift` : `NavigationStack`, « Passer » (`separatedGuideSkip`) en `.topBarTrailing` sur chaque scène, titre `.isHeader` avec `@AccessibilityFocusState` après « Suivant », phrase, `StepDots`, bouton principal (`separatedGuidePrimary`) ; `session.open()` en `.onAppear`, `finish(.skipped)` en `.onDisappear` ; `.animation(reduceMotion ? nil : DesignTokens.Animation.stepTransition, value: step)` ; `.standardSheetPresentation()`, `.trackScreen("NetWorth_SeparatedGuide")`.
2. `SeparatedGuideScene.swift` : les trois dessins du Wireframe (scène 1 : 3 000 et Compte commun 4 000 avec `SeparatedBadge()` ; scène 2 : « Loyer 2 400 », « 4 000 → 1 600 », « Ton disponible ne bouge pas » sous 3 000 ; scène 3 : « Ta part 1 500 », « 3 000 → 1 500 », « 1 600 → 3 100 ») ; chiffres par `asCompactAmount(for:)` (sans code de devise, jamais masqués) ; arrivée en `.contentTransition(.numericText(countsDown:))` ; `@Environment(\.accessibilityReduceMotion)` lu par la timeline ; carte en `.accessibilityElement(children: .ignore).accessibilityLabel(...)` avec la phrase de la scène (`AppLocale.string("Exemple : le loyer de \(…) fait passer le compte commun de \(…) à \(…), ton disponible ne bouge pas.")`).

### `3)` Le formulaire du compte ouvre le guide (CA1, CA5, CA6)

> Au premier passage du réglage sur non, et à la demande, par-dessus un formulaire qui reste affiché.

1. `AssetFormSheet.swift` : le corps du type est à 300 lignes, le seuil d'avertissement `type_body_length` d'`ios/.swiftlint.yml:40-42` (mesuré par `swiftlint`), et SwiftLint 0.65.1 ne compte pas une `extension` du même fichier (essayé). Le type ne gagne donc que `@AppStorage(SeparatedGuideGate.storageKey) private var hasSeenSeparatedGuide = false` et `@State private var guideSource: SeparatedGuideSource?` ; `countsInBudgetBlock` (`:118-135`) part dans une `extension AssetFormSheet` en fin de fichier, avec la liaison du réglage, `openGuide(_:)` et le lien (les membres `private` restent lisibles dans le même fichier).
2. Le `Toggle` (`:121`) lit une liaison dont le `set` écrit `draft.countsInBudget` puis appelle `openGuide(.auto)` quand `SeparatedGuideGate.opensByItself(hasSeen:isCounted:)` le dit : seul un geste ouvre le guide, jamais une valeur de départ.
3. `openGuide(_:)` : rien si `guideSource` ou `pendingAnnouncement` est posé ; `focus = nil` (comme `save()` avant `pendingAnnouncement`) ; `hasSeenSeparatedGuide = true` ; `guideSource = source`.
4. Lien « Comment ça marche ? » (`separatedGuideLink`) dans `countsInBudgetBlock`, sous les légendes, `.frame(minHeight: DesignTokens.ListRow.minHeight)` sur le `Button`, qui appelle `openGuide(.help)`.
5. `.sheet(item: $guideSource) { SeparatedGuideSheet(source: $0, currency: userSettingsStore.currency) { guideSource = nil } }` posé sur `countsInBudgetBlock` dans l'extension, pas à côté de `.sheet(item: $pendingAnnouncement)` (`:86`) : une feuille par vue, présentée seulement pendant que le formulaire est affiché, jamais pendant qu'une feuille se ferme.

### `4)` Le message de la comparaison (CA8)

> La première comparaison terminée sur l'appareil, comptes lus, le dit une fois à qui suivait un compte, sans présenter de feuille pendant qu'elle se ferme.

1. `ReconcileValuesNotice.swift` : `enum ReconcileValuesNoticeGate { static let storageKey = "hasSeenReconcileValuesNotice"; enum Outcome { case show, mark, none }; static func outcome(hasSeen: Bool, followedBefore: Bool?) -> Outcome }` (`none` si vu ou comptes non lus, `show` si un compte était suivi, sinon `mark`) ; `struct ReconcileValuesNoticeView` (texte selon `hasDefaultAccount`, bouton « Compris » `reconcileValuesNoticeDone`).
2. `ReconcileAccountsFlow.swift`, à côté de `linksToNetWorth` (`:164`) : `var followedBefore: Bool? { ownAccounts.map { $0.contains(where: \.inPulpe) } }` ; `ownAccounts` est figé à l'ouverture (`:55`, `:89`) et `applyAccountLinks` écrit dans `AssetStore`, pas dans le flux.
3. `ReconcileCompareStepView.swift` : une propriété `close: @MainActor () -> Void` remplace les deux `dismiss()` de fin (`:446`, `:457`) ; seul appelant `ReconcileAccountsSheet.swift:101`.
4. `ReconcileAccountsSheet.swift` : `@AppStorage(ReconcileValuesNoticeGate.storageKey) private var hasSeenValuesNotice = false`, `@State private var showsValuesNotice = false` ; `endComparison()` lit l'issue, écrit la clé pour `show` et `mark`, pose `showsValuesNotice` pour `show`, sinon `dismiss()` ; la `NavigationStack` (`:106-140`) gagne la branche `else if showsValuesNotice` avec `ReconcileValuesNoticeView(hasDefaultAccount: userSettingsStore.defaultAccountId != nil) { dismiss() }` et le titre de barre « Comparer avec mes comptes » ; `.interactiveDismissDisabled` (`:144-146`) bloque aujourd'hui le glissement tant que `flow.hasTypedBalance` (`ReconcileAccountsFlow.swift:116`), qui reste vrai après la fin : la condition devient `flow.hasTypedBalance && !showsValuesNotice`, pour que le glissement ferme la page du message comme « Compris ».

### `5)` Le sous-titre du virement (CA9)

> Le formulaire dit que Pulpe n'envoie pas d'argent.

1. `TransferFormSheet.swift` (`:60`) : premier élément du contenu, quand `!draft.isCreationLine`, `Text("Note un virement déjà fait à ta banque. Je n'envoie pas d'argent.")` au style de la phrase sous « Vers » (`:77-83`), `.accessibilityIdentifier("transferSubtitle")` ; la suppression est une autre feuille (`:93`), qui ne le montre pas.

### `6)` Textes et preuves de la couche

> Les textes existent en fr, en, de, it, et chaque règle a vu son test rouge une fois. Dans chaque tâche, les tests s'écrivent avant le code et se voient d'abord rouges.

1. `Localizable.xcstrings` : chaque texte nouveau (clé française, `en`, `de`, `it` de la table « UI text » de `planner-notes.md`) ; « Suivant », « Passer », « Compris », « Étape %lld sur %lld », « Séparé du budget », « Disponible à dépenser », « Ton disponible ne bouge pas » existent déjà.
2. `SeparatedGuideTests.swift` : chiffres ; une seule fin par ouverture (`completed`, puis `skipped` par « Passer » et par la disparition) ; `source` seule propriété ; porte (`opensByItself` sur les quatre cas) ; timeline réglée d'emblée sous mouvements réduits. `ReconcileValuesNoticeTests.swift` : les quatre issues ; `followedBefore` `nil` sans comptes, vrai avec un compte suivi, faux sinon, inchangé après `linkPlan`.
3. Casser une fois puis rétablir : la garde de `finish` ; `opensByItself` vrai quand déjà vu ; la clé du guide écrite à la fermeture au lieu de l'ouverture ; `mark` qui n'écrit pas la clé ; `followedBefore` lu sur `assetStore` au lieu du flux ; `reduceMotion` ignoré par la timeline.
4. `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO`, cible `PulpeTests` entière, nombre de tests exécutés lu ; `swiftlint` sans nouvel avertissement sur les fichiers touchés (`type_body_length` 300, `file_length` 500).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | `SeparatedGuideSample` rend 1 600, 1 500 et 3 100 ; une session n'envoie que `viewed` et une seule fin, avec `source` seulement ; la porte n'ouvre qu'au passage sur non d'un appareil qui n'a pas vu le guide. |
| 2    | Les trois scènes montrent les titres, phrases et chiffres du ticket ; sous mouvements réduits chacune est dans son état final dès son apparition ; VoiceOver lit une phrase par exemple, la scène 2 étant celle de CA7. |
| 3    | Le premier passage sur non ouvre le guide par-dessus le formulaire, en création comme en modification ; après « Passer », le formulaire est tel qu'il était, réglage sur non, rien d'enregistré ; le lien ouvre le guide sur oui comme sur non. |
| 4    | La première comparaison terminée avec un compte suivi affiche le message (texte selon le compte par défaut) jusqu'à « Compris » ou un glissement ; les suivantes se ferment comme avant ; aucune feuille n'est présentée pendant que la comparaison se ferme. |
| 5    | Le sous-titre est sous « Noter un virement » et « Modifier le virement », jamais pour une ligne de création. |
| 6    | Chaque cassure fait échouer un test ; la cible `PulpeTests` (nombre exécuté > 0) et `swiftlint` sont verts. |
