---
status: implemented
---

# Instruction: Couche D : Android (guide, lien, message de la comparaison, sous-titre du virement)

## Architecture projection

```txt
.
└── android/src/
    ├── core/i18n/catalogs/
    │   ├── fr.json ✏️
    │   ├── en.json ✏️
    │   ├── de.json ✏️
    │   └── it.json ✏️
    └── features/
        ├── net-worth/
        │   ├── separated-guide.ts ✅
        │   ├── separated-guide.spec.ts ✅
        │   ├── separated-guide-gate.ts ✅
        │   ├── separated-guide-gate.spec.ts ✅
        │   └── components/
        │       ├── separated-guide-sheet.tsx ✅
        │       ├── separated-guide-sheet.spec.tsx ✅
        │       ├── asset-form-sheet.tsx ✏️
        │       ├── asset-form-sheet.spec.tsx ✏️
        │       ├── transfer-sheet.tsx ✏️
        │       └── transfer-sheet.spec.tsx ✏️
        └── current-month/
            ├── reconcile-values-notice-gate.ts ✅
            ├── reconcile-values-notice-gate.spec.ts ✅
            └── components/
                ├── reconcile-values-notice.tsx ✅
                ├── reconcile-accounts-sheet.tsx ✏️
                └── reconcile-accounts-sheet.spec.tsx ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jest, MMKV en mémoire (`android/jest.setup.js:7`), reanimated simulé à la main avec `useReducedMotion` réglable, `captureEvent` simulé ; Compte courant (own, budget, défaut, suivi) et Compte commun (own, budget) | suites prêtes | cli |
| Happy path | `separatedGuideFigures` | 1 600, 1 500, 3 100 | cli |
| Happy path | Switch « Compter dans mon budget du mois » passé sur non, première fois (CA1) | le formulaire s'efface, le guide paraît avec `source: "auto"`, `separated_account_guide_viewed` ; aucune mutation | system |
| Happy path | Scènes 1 à 3, « Compris » (CA2 à CA4) | textes et chiffres du ticket ; une seule fin `completed` ; le formulaire revient, réglage sur non | system |
| Happy path | Première comparaison terminée avec Compte courant suivi (CA8) | la feuille montre le message et « Compris » ; `onRecorded` ou `onDismiss` n'est appelé qu'après « Compris » ; suivi écrit une fois ; `account_reconciliation_completed` une fois | system |
| Edge case  | « Passer » deux fois, retour, voile, démontage sans sortie (CA5) | une seule fin `skipped` | system |
| Edge case  | Repasser sur oui puis non ; lien sur oui et sur non ; flag éteint (CA1, CA6) | pas d'ouverture d'elle-même ; `source: "help"` ; ni Switch, ni lien | system |
| Edge case  | `useReducedMotion` vrai ; `accessibilityLabel` de chaque scène (CA7) | figures d'arrivée affichées d'emblée ; une phrase par exemple, scène 2 celle du ticket | system |
| Edge case  | Message déjà vu ; comptes non lus (`null`) ; aucun compte suivi ; sans compte par défaut (CA8) | se ferme comme avant ; sans marquer ; marque sans montrer ; texte sans compte par défaut | system |
| Edge case  | Ligne « Création de … » (CA9) | pas de sous-titre | system |
| Teardown   | Fin des suites | mocks remis par `beforeEach` | cli |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Formulaire du compte (FormModal)          │
│     Compter dans mon budget du mois    [ ◯ ]  │
│     Les mouvements de ce compte restent …     │
│ (2) Comment ça marche ?                       │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (3) Ta part sort de ton budget       Passer   │
│ (4) ┌──────────────────────────────────────┐ │
│     │ Disponible à dépenser  3 000 → 1 500 │ │
│     │          Ta part 1 500 ↓             │ │
│     │ Compte commun [Séparé du budget]     │ │
│     │                      1 600 → 3 100   │ │
│     └──────────────────────────────────────┘ │
│ (5) Ta part de 1 500 est une dépense …        │
│ (6) ● ● ━━                                    │
│     [              Compris               ]    │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (7) Comparer avec mes comptes                 │
│     Je ne change plus la valeur de tes …      │
│     [              Compris               ]    │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (8) Noter un virement                         │
│     Note un virement déjà fait à ta banque. … │
└──────────────────────────────────────────────┘
```

1. `countsField` (`asset-form-sheet.tsx:374-394`), inchangé sauf le lien ; le formulaire s'efface sous le guide comme sous l'annonce.
2. Lien texte sous la phrase du réglage, sur oui comme sur non, dans le bloc du flag.
3. Titre de la scène et « Passer » par `headerAction` du `FormModal`, sur chaque scène.
4. Carte de l'exemple, `accessible` avec une phrase par scène ; badge `StateChip` « Séparé du budget » ; une figure qui bouge se lit « avant → après ».
5. Phrase de la scène.
6. `StepDots` (label « Étape N sur 3 ») et le bouton principal, « Suivant » puis « Compris ».
7. Page du message dans le `FormModal` de la comparaison, après la fin.
8. `subtitle` du `FormModal` du virement, sauf pour une ligne de création.

## Tasks to do

### `1)` Le contenu du guide et sa porte (CA2 à CA4, CA6)

> Les chiffres se calculent, et l'appareil retient qu'il a vu le guide.

1. `features/net-worth/separated-guide.ts` : `SEPARATED_GUIDE_STEPS = ["separate", "spend", "share"] as const`, `SeparatedGuideSource = "auto" | "help"`, `SEPARATED_GUIDE_SAMPLE` (3 000, 4 000, 2 400, 1 500), `separatedGuideFigures(sample)` (`accountAfterRent`, `availableAfterShare`, `accountAfterShare`), `guideAction(index)` (`"next"` puis `"done"`) ; `separated-guide.spec.ts` : 1 600, 1 500, 3 100 et les actions.
2. `features/net-worth/separated-guide-gate.ts`, sur le modèle de `net-worth-intro-gate.ts` : `createMMKV({ id: "pulpe-net-worth" })`, clé `pulpe-separated-guide-seen`, `hasSeenSeparatedGuide()`, `markSeparatedGuideSeen()` ; spec « non vu jusqu'au marquage, puis vu ».

### `2)` La feuille du guide (CA2 à CA5, CA7)

> Trois scènes animées, réglées d'emblée sous mouvements réduits, une phrase par exemple, une seule fin par ouverture.

1. `separated-guide-sheet.tsx`, sur le modèle de `net-worth-intro-sheet.tsx` : un `FormModal` (`isVisible`, `onDismiss` qui finit en `skipped`, `title` de la scène, `headerAction` « Passer » `testID="separated-guide-skip"` comme `reconcile-guide-page.tsx`, `footer` avec `StepDots label={t("netWorth.separatedGuide.stepOf", …)}` et le bouton `testID="separated-guide-primary"`).
2. Scènes du Wireframe : carte `accessible accessibilityLabel={…}` (phrase `netWorth.separatedGuide.scenes.<scene>.example`), badge `StateChip` avec `netWorth.account.separatedBadge` (comme `separated-account-section.tsx:38-40`), « Ton disponible ne bouge pas » par `budgets.impact.neutral` ; chiffres par `Intl.NumberFormat(CURRENCY_METADATA[currency].numberLocale, { maximumFractionDigits: 0 })`, comme `plain()` (`features/current-month/reconciliation.ts:63-68`) sans décimale, jamais `formatCompactAmount` qui masque les montants (`core/ui/amount-format.ts:74-78`).
3. Animations reanimated (`withDelay`, `withTiming`, `countAt` de `net-worth-intro.ts`) ; `useReducedMotion()` : valeurs partagées à 1 et figures d'arrivée d'emblée.
4. Événements : `SEPARATED_ACCOUNT_GUIDE_VIEWED { source }` à l'ouverture ; ref `isFinished` et `finish(outcome)` qui n'envoie que la première fin (`COMPLETED` sur « Compris », `SKIPPED` sinon) ; nettoyage au démontage qui envoie `SKIPPED` une fois si aucune sortie n'a eu lieu (comme `reconcile-guide-page.tsx`).
5. `separated-guide-sheet.spec.tsx`, mocks de `net-worth-intro-sheet.spec.tsx` : `viewed` avec `source` ; « Compris » une fin `completed` ; « Passer » deux fois une fin `skipped` ; démontage sans sortie une fin `skipped` ; phrase de la scène 2 égale au texte du ticket formaté par la devise ; sous `useReducedMotion` vrai, 1 600 affiché d'emblée.

### `3)` Le formulaire du compte ouvre le guide (CA1, CA5, CA6)

> Au premier passage sur non, et à la demande, sans jamais deux modales à la fois.

1. `asset-form-sheet.tsx` : `const [guideSource, setGuideSource] = useState<SeparatedGuideSource | null>(null)` ; `onValueChange` du Switch (`:381-385`) appelle `change({ countsInBudget })` puis `openGuide("auto")` quand la valeur passe à faux et que `hasSeenSeparatedGuide()` est faux.
2. `openGuide(source)` : rien si un guide ou une annonce est ouvert ; `Keyboard.dismiss()` ; `markSeparatedGuideSeen()` ; `setGuideSource(source)`.
3. Lien « Comment ça marche ? » (`Button mode="text"`, `testID="separated-guide-link"`) sous la phrase du réglage (`:387-394`), sur oui comme sur non, qui appelle `openGuide("help")`.
4. `FormModal` du formulaire : `isVisible={announcement === null && guideSource === null}` (`:286`) ; `SeparatedGuideSheet` frère de `ImpactConfirmSheet` (`:520`), `currency={baseCurrency}`, `onFinish={() => setGuideSource(null)}`. Le brouillon vit dans `AssetFormSheet` (`:105-118`) : il revient tel quel.
5. `asset-form-sheet.spec.tsx` (porte simulée) : passage sur non : formulaire caché, guide visible en `"auto"`, marquage ; fin du guide : formulaire visible, Switch sur non, aucune mutation ; déjà vu : rien ; lien en `"help"` sur oui et sur non ; flag éteint : ni Switch ni lien.

### `4)` Le message de la comparaison (CA8)

> La première comparaison terminée sur l'appareil, comptes lus, le dit une fois à qui suivait un compte, dans sa propre feuille.

1. `features/current-month/reconcile-values-notice-gate.ts` : `createMMKV({ id: "pulpe-reconcile" })`, clé `pulpe-reconcile-values-notice-seen`, `hasSeenReconcileValuesNotice()`, `markReconcileValuesNoticeSeen()`, et `valuesNoticeOutcome({ hasSeen, followedBefore })` (`"none"` si vu ou `followedBefore === null`, `"show"` si vrai, sinon `"mark"`) ; spec des quatre issues et du marquage.
2. `components/reconcile-values-notice.tsx` : `useReconcileValuesNoticePage({ notice, onDone })` qui rend `{ body, footer }` (texte `home.reconcile.valuesNotice.<text>`, bouton « Compris » `testID="reconcile-values-notice-done"`), comme `useReconcileGuidePage`.
3. `reconcile-accounts-sheet.tsx` : `defaultAccountId` par `useUserSettings()` (déjà importé, `:23`, `:138`) ; état `valuesNotice` `{ text: "withDefault" | "withoutDefault"; after: "recorded" | "dismissed" } | null`, remis à `null` par `reset()` ; `endComparison(after)` lit l'issue avec `followedBefore = accounts == null ? null : accounts.assets.some((asset) => asset.inPulpe)` (instantané de l'ouverture, `:168-170`), marque pour `"show"` et `"mark"`, pose `valuesNotice` pour `"show"`, sinon termine (`reset(); onRecorded()` ou `reset(); onDismiss()`) ; appelé après `complete(…)` dans `record()` (`:486-491`) et `leave()` (`:500-505`).
4. `FormModal` de la comparaison (`:571-601`) : quand `valuesNotice` est posé, corps et pied du message, titre `home.reconcile.title`, `onDismiss` et `onBack` qui terminent comme « Compris », ni « ? » ni retour.
5. `reconcile-accounts-sheet.spec.tsx` : la porte simulée « déjà vu » par défaut (attentes existantes inchangées), `defaultAccountId` dans le mock de `user-settings-queries` (`:119`) ; cas non vu : avec un compte suivi, message puis `onRecorded` seulement après « Compris », `follow.mutate` une fois, `ACCOUNT_RECONCILIATION_COMPLETED` une fois ; sans compte suivi, `onRecorded` tout de suite et marquage ; flag éteint, ni message ni marquage ; sans compte par défaut, texte `withoutDefault`.

### `5)` Le sous-titre du virement (CA9)

> Le formulaire dit que Pulpe n'envoie pas d'argent.

1. `transfer-sheet.tsx` (`:183-187`) : `subtitle={isCreationLine ? undefined : t("netWorth.transfer.subtitle")}` sur le `FormModal` (prop existante, `core/ui/sheet.tsx:61-62`) ; la suppression passe par `ImpactConfirmSheet`, qui ne le montre pas.
2. `transfer-sheet.spec.tsx` : présent en création et en modification, absent pour une ligne de création.

### `6)` Textes et preuves de la couche

> Les textes existent en fr, en, de, it, et chaque règle a vu son test rouge une fois. Dans chaque tâche, les specs s'écrivent avant le code et se voient d'abord rouges.

1. `netWorth.separatedGuide.*`, `home.reconcile.valuesNotice.{withDefault,withoutDefault,done}`, `netWorth.transfer.subtitle` dans les quatre catalogues (table « UI text » de `planner-notes.md`, interpolation `%{…}`) ; réutiliser `netWorth.account.separatedBadge`, `home.hero.eyebrow` (« Disponible à dépenser ») et `budgets.impact.neutral`.
2. Casser une fois puis rétablir : l'ouverture sans lire la porte ; le marquage à la fin au lieu de l'ouverture ; la garde `isFinished` ; le nettoyage au démontage ; `onRecorded` appelé avant « Compris » ; `followedBefore` lu après `reset()` ; le sous-titre sur une ligne de création.
3. `pnpm --dir android exec jest src/features/net-worth src/features/current-month src/core/i18n --coverage=false`, puis `pnpm --dir android quality` et `pnpm deps:check:android` à la racine.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Les figures valent 1 600, 1 500 et 3 100 ; la porte dit « non vu » jusqu'au marquage, puis « vu ». |
| 2    | Les trois scènes montrent les titres, phrases et chiffres du ticket, « Passer » partout, « Compris » à la fin ; une ouverture envoie `viewed` et exactement une fin ; sous mouvements réduits chaque scène est dans son état final ; chaque exemple se lit en une phrase. |
| 3    | Le premier passage sur non ouvre le guide à la place du formulaire, en création comme en modification ; le formulaire revient tel quel, réglage sur non, rien d'enregistré ; le lien l'ouvre sur oui comme sur non ; flag éteint, rien. |
| 4    | La première comparaison terminée avec un compte suivi montre le message (texte selon le compte par défaut) jusqu'à « Compris » ; sinon la feuille se ferme comme avant ; specs existantes vertes. |
| 5    | Le sous-titre est sous « Noter un virement » et « Modifier le virement », jamais pour une ligne de création. |
| 6    | Chaque cassure fait échouer une spec ; Jest, `quality` et `deps:check:android` verts. |
