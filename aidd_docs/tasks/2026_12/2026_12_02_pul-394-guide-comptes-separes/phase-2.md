---
status: implemented
---

# Instruction: Couche B : web (guide, lien, message de la comparaison, sous-titre du virement)

## Architecture projection

```txt
.
└── frontend/
    ├── e2e/tests/features/account-reconciliation.spec.ts ✏️
    └── projects/webapp/
        ├── public/i18n/
        │   ├── fr.json ✏️
        │   ├── en.json ✏️
        │   ├── de.json ✏️
        │   └── it.json ✏️
        └── src/app/
            ├── core/storage/
            │   ├── storage-keys.ts ✏️
            │   └── storage-schemas.ts ✏️
            ├── pattern/reconcile-accounts/
            │   ├── reconcile-values-notice.ts ✅
            │   ├── reconcile-values-notice.spec.ts ✅
            │   ├── reconcile-accounts-dialog.ts ✏️
            │   ├── reconcile-accounts-dialog.html ✏️
            │   ├── reconcile-accounts-dialog.scss ✏️
            │   └── reconcile-accounts-dialog.spec.ts ✏️
            └── feature/net-worth/components/
                ├── separated-guide.model.ts ✅
                ├── separated-guide.model.spec.ts ✅
                ├── separated-guide-dialog.ts ✅
                ├── separated-guide-dialog.spec.ts ✅
                ├── asset-form-dialog.ts ✏️
                ├── asset-form-dialog.spec.ts ✏️
                ├── transfer-form-dialog.ts ✏️
                └── transfer-form-dialog.spec.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Specs Vitest, flag `net_worth` allumé, devise CHF puis EUR, `localStorage` vide ; Compte courant (own, budget, défaut, suivi) et Compte commun (own, budget) | formulaire, guide et comparaison prêts | cli |
| Happy path | Modifier Compte commun, passer « Compter dans mon budget du mois » sur non (CA1) | le guide s'ouvre par-dessus le formulaire avec `source: 'auto'` ; `separated_account_guide_viewed { source: 'auto' }` ; aucun appel d'API | browser |
| Happy path | Scènes 1 à 3, puis « Compris » (CA2 à CA4) | titres, phrases et chiffres du ticket : 3 000 et 4 000 avec le badge ; 4 000 → 1 600 et « Ton disponible ne bouge pas » ; 3 000 → 1 500 et 1 600 → 3 100 ; une seule fin `completed` | browser |
| Happy path | Première comparaison terminée avec Compte courant suivi, compte par défaut posé (CA8) | page du message avec le texte du ticket et « Compris » ; le suivi s'écrit une fois ; « Compris » ferme | browser |
| Happy path | Ouvrir « Noter un virement » (CA9) | sous le titre, « Note un virement déjà fait à ta banque. Je n'envoie pas d'argent. » | browser |
| Edge case  | « Passer » à la scène 2, Échap, clic hors du guide (CA5) | une seule fin `skipped` ; le formulaire reste ouvert, réglage sur non, rien d'enregistré | browser |
| Edge case  | Repasser sur oui puis sur non, puis « Comment ça marche ? » sur oui et sur non (CA6) | pas d'ouverture d'elle-même ; le lien ouvre le guide avec `source: 'help'` | browser |
| Edge case  | Création d'un compte, réglage sur non (CA1) ; flag éteint | guide ouvert ; ni réglage, ni lien, ni guide | browser |
| Edge case  | `prefers-reduced-motion: reduce` ; lecture de l'arbre d'accessibilité (CA7) | chaque scène dans son état final ; dessin `aria-hidden`, une phrase par exemple, points nommés « Étape N sur 3 » | browser |
| Edge case  | Comparaison suivante ; première comparaison sans compte suivi ; flag éteint ou lecture des comptes ratée ; sans compte par défaut (CA8) | se ferme comme avant ; se ferme et note la clé ; se ferme sans noter la clé ; texte sans compte par défaut | browser |
| Edge case  | Ligne « Création de … » ; étape « Supprimer ce virement ? » (CA9) | pas de sous-titre | browser |
| Teardown   | Fin des specs et de l'e2e | `localStorage` vidé par les suites | cli |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Formulaire du compte                      │
│     Compter dans mon budget du mois   [ ●  ]  │
│     Les mouvements de ce compte restent …     │
│ (2) Comment ça marche ?                       │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (3) ● ━━ ○ ○                        Passer    │
│ (4) ┌──────────────────────────────────────┐ │
│     │ Disponible à dépenser          3 000 │ │
│     │ Ton disponible ne bouge pas          │ │
│     │ Compte commun [Séparé du budget]     │ │
│     │                      4 000 → 1 600   │ │
│     │            Loyer 2 400 ↗             │ │
│     └──────────────────────────────────────┘ │
│ (5) Ses dépenses ne touchent que lui          │
│     Le loyer de 2 400 part du compte commun … │
│ (6)                               [Suivant]   │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (7) Comparer avec mes comptes                 │
│     Je ne change plus la valeur de tes …      │
│                                   [Compris]   │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (8) Noter un virement                         │
│     Note un virement déjà fait à ta banque. … │
└──────────────────────────────────────────────┘
```

1. Le réglage existant (`asset-form-dialog.ts:225-254`) et ses phrases, inchangés.
2. Lien texte sous le réglage, dans le bloc du flag, visible sur oui comme sur non, en création et en modification ; ouvre le guide avec `source: 'help'`.
3. Points de progression, nommés « Étape N sur 3 » pour le lecteur d'écran (comme le guide de la comparaison) ; « Passer » sur chaque scène.
4. L'exemple, `aria-hidden="true"`, suivi d'une phrase `sr-only` ; chiffres au format de la devise, sans décimale ni code ; une figure qui bouge se lit « avant → après », l'arrivée entre par une animation CSS.
5. Titre (`h2`, nom du dialogue) et phrase de la scène.
6. « Suivant » aux scènes 1 et 2, « Compris » à la scène 3.
7. Page du message à la place des étapes de la comparaison, après la fin ; « Compris » ferme.
8. Sous-titre du virement, en création et en modification d'un virement seulement.

## Tasks to do

### `1)` Les clés « vu » de l'appareil

> Le guide et le message ne s'ouvrent d'eux-mêmes qu'une fois par appareil.

1. `core/storage/storage-keys.ts` (`:36-44`) : `SEPARATED_GUIDE_SEEN: 'pulpe-separated-guide-seen'` sous `NET_WORTH_INTRO_SEEN`, `RECONCILE_VALUES_NOTICE_SEEN: 'pulpe-reconcile-values-notice-seen'` sous `RECONCILE_GUIDE_SEEN`, un commentaire d'une ligne chacune.
2. `core/storage/storage-schemas.ts` (`:109-120`) : `{ version: 1, schema: z.boolean(), scope: 'app' }` pour les deux, comme les deux guides.

### `2)` Le contenu du guide et ses chiffres (CA2 à CA4)

> Les chiffres d'arrivée se calculent à partir des quatre du ticket, comme `GUIDE_GAP`.

1. `separated-guide.model.ts` : `SEPARATED_GUIDE_SCENES = ['separate', 'spend', 'share'] as const`, `SeparatedGuideSource = 'auto' | 'help'`, `SEPARATED_GUIDE_SAMPLE = { available: 3000, account: 4000, rent: 2400, share: 1500 }`, `separatedGuideFigures(sample)` qui rend `accountAfterRent` (`account − rent`), `availableAfterShare` (`available − share`), `accountAfterShare` (`account − rent + share`), et `guideAction(index)` (`'next'` puis `'done'`).
2. `separated-guide.model.spec.ts` : 1 600, 1 500 et 3 100 ; `guideAction` sur les trois scènes.

### `3)` Le dialogue du guide (CA2 à CA5, CA7)

> Un guide en trois scènes qui se ferme d'une seule fin, copié du guide de « Mon patrimoine ».

1. `separated-guide-dialog.ts`, sur le modèle de `net-worth-intro-dialog.ts` : `MatDialogRef`, `MAT_DIALOG_DATA` `{ source }`, `@switch` des trois scènes dans `<div class="scene" aria-hidden="true">`, phrase `<p class="sr-only">` par scène (`netWorth.separatedGuide.scenes.<scene>.example` avec ses chiffres), titre `h2` `id="separated-guide-title"`, phrase de la scène, région du Wireframe.
2. Rangée du haut avec les points (`role="img"`, `aria-label` « Étape N sur 3 », comme `reconcile-guide.ts`) et « Passer » (`data-testid="separated-guide-skip"`) sur chaque scène ; bouton principal `data-testid="separated-guide-primary"`, « Suivant » puis « Compris », qui ferme avec `'completed'`.
3. Dessin : scène 1 « Disponible à dépenser » 3 000 et « Compte commun » 4 000 avec le badge `budget.separatedAccount.badge` (classe `chip chip-default` de `net-worth-asset-row.ts:94-98`) ; scène 2 « Loyer 2 400 » qui part du compte commun, « 4 000 → 1 600 », « Ton disponible ne bouge pas » (`movementEffect.available.same`) sous 3 000 ; scène 3 « Ta part 1 500 » qui va du disponible au compte commun, « 3 000 → 1 500 » et « 1 600 → 3 100 ». Chiffres par `formatNumber(value, CURRENCY_CONFIG[currency].numberLocale, '1.0-0')`, sans code de devise (comme `sceneParams`, `net-worth-intro-dialog.ts:500-504`, sans le code).
4. Animations en `@keyframes` CSS, délais `calc(var(--i) * …)` ; `@media (prefers-reduced-motion: reduce)` : aucune animation, chaque scène dans son état final (figure d'arrivée affichée, éléments présents).
5. Événements par `AnalyticsService` : `SEPARATED_ACCOUNT_GUIDE_VIEWED { source }` dans le constructeur ; un seul `afterClosed().subscribe` : `'completed'` donne `SEPARATED_ACCOUNT_GUIDE_COMPLETED { source }`, toute autre sortie (« Passer », Échap, clic dehors) `SEPARATED_ACCOUNT_GUIDE_SKIPPED { source }`.
6. `separated-guide-dialog.spec.ts`, mocks de `net-worth-intro-dialog.spec.ts` (`afterClosed` sur un `Subject`) : `viewed` avec `source` ; « Compris » donne une seule fin `completed` ; « Passer » puis Échap (`closed.next(undefined)`) une seule fin `skipped` ; libellé des points par scène ; phrase de la scène 2 égale au texte du ticket avec les chiffres formatés par la devise (jamais un littéral tapé) ; dessin `aria-hidden`.

### `4)` Le formulaire du compte ouvre le guide (CA1, CA5, CA6)

> Au premier passage sur non sur l'appareil, et à la demande par « Comment ça marche ? ».

1. `asset-form-dialog.ts` : injecter `StorageService` ; `setCountedInBudget` (`:466-468`) ouvre le guide en `'auto'` quand la valeur passe à faux et que `SEPARATED_GUIDE_SEEN` est absent ; seul l'évènement `(change)` du réglage l'appelle (une valeur de départ déjà sur non n'ouvre rien).
2. `openGuide(source)` : garde de réentrée comme `#isIntroOpen` (`net-worth-page.ts:452-465`), `SEPARATED_GUIDE_SEEN` écrit à l'ouverture, puis `this.#dialog.open(SeparatedGuideDialog, { data: { source }, ariaLabelledBy: 'separated-guide-title', ... })` à la taille du formulaire (`panelClass: 'full-screen-dialog'` quand `data.isFullScreen`, sinon `width: '560px'`, `maxWidth: 'calc(100vw - 48px)'`, comme `NetWorthDialogService.#size`), attente de `afterClosed`.
3. Lien « Comment ça marche ? » (`matButton`, `type="button"`, `class="self-start"`, `data-testid="separated-guide-link"`) dans le bloc `@if (isNetWorthEnabled)` (`:225-254`), sous les phrases, sur oui comme sur non, qui appelle `openGuide('help')`.
4. `asset-form-dialog.spec.ts` : création et modification, passage sur non ouvre le dialogue une fois avec `'auto'` et écrit la clé ; repasser sur oui puis sur non n'ouvre plus rien ; le lien ouvre avec `'help'` sur oui et sur non ; après la fermeture le modèle garde `countedInBudget: false` et aucun appel `create$` / `update$` n'est parti ; flag éteint : ni réglage ni lien.

### `5)` Le message de la comparaison (CA8)

> La première comparaison terminée sur l'appareil, comptes lus, le dit une fois à qui suivait un compte.

1. `reconcile-values-notice.ts` : `valuesNoticeOutcome({ hasSeen, followedBefore })`, `followedBefore` `boolean | null` (`null` : comptes non lus), qui rend `'none'` si `hasSeen` ou `followedBefore === null`, `'show'` si `followedBefore`, sinon `'mark'` ; `reconcile-values-notice.spec.ts` pour les quatre cas.
2. `reconcile-accounts-dialog.ts` : `#storage` (`StorageService`, déjà injecté, `:183`) ; dans `#complete` (`:609-619`), après `void this.#saveLinks()`, lire l'issue avec `followedBefore = this.data.netWorth === null ? null : this.#followed.length > 0` ; `'show'` ou `'mark'` écrivent `RECONCILE_VALUES_NOTICE_SEEN` ; `'show'` pose `valuesNotice` (`'withDefault'` quand `#userSettings.defaultAccountId()` n'est pas `null`, sinon `'withoutDefault'`) au lieu de fermer ; sinon `this.#dialogRef.close()` comme aujourd'hui.
3. Page du message, sur le modèle du guide de la comparaison qui cache ses voisins par une classe d'hôte (`:host(.guide-open) > :not(pulpe-reconcile-guide)`, `reconcile-accounts-dialog.scss:11-13`) : `host` (`reconcile-accounts-dialog.ts:173-176`) gagne `'[class.notice-open]': 'valuesNotice() !== null'` ; la scss gagne `:host(.notice-open) > :not(.values-notice) { display: none; }`, qui cache l'en-tête (flèche retour et « ? » compris), les étapes et le pied ; le html gagne, après le bloc du guide (lignes 1-3), `@if (valuesNotice(); as notice) { <section class="values-notice" data-testid="reconcile-values-notice"> }` avec le titre `h2 mat-dialog-title` « Comparer avec mes comptes » (`currentMonth.reconcile.title`), le texte (`currentMonth.reconcile.valuesNotice.<notice>`) et « Compris » (`data-testid="reconcile-values-notice-done"`), qui appelle `close()` ; le texte prend le focus comme un titre d'étape (`#isHeadingToFocus`). Échap et clic dehors ferment déjà par `close()` (`:314-326`).
4. `reconcile-accounts-dialog.spec.ts` : la clé déjà vue au début des cas existants qui terminent ; nouveaux cas : avec Compte courant suivi, `leave()` puis `record()` montrent le message, `close` non appelé, `account_reconciliation_completed` une fois, le suivi écrit une fois ; « Compris » ferme ; la clé écrite ; un second dialogue se ferme directement ; sans compte suivi : fermé et clé écrite ; `netWorth: null` : fermé, clé absente ; sans compte par défaut : texte `withoutDefault`.
5. `frontend/e2e/tests/features/account-reconciliation.spec.ts` : `markGuideSeen` (`:16-27`) écrit aussi `pulpe-reconcile-values-notice-seen` ; un cas de plus, sans cette clé, qui termine une comparaison avec le compte suivi de la fixture (`:69`) et voit le message puis le ferme par « Compris ».

### `6)` Le sous-titre du virement (CA9)

> Le formulaire dit que Pulpe n'envoie pas d'argent.

1. `transfer-form-dialog.ts` (`:69-76`) : le `h2` passe dans un `div` en colonne avec un `<p class="text-body-medium text-on-surface-variant" data-testid="transfer-subtitle">` (`netWorth.transfer.subtitle`), affiché quand `!isCreationLine && !isConfirmingDelete()`.
2. `transfer-form-dialog.spec.ts` : présent en création et en modification d'un virement, absent pour une ligne de création et à l'étape de suppression.

### `7)` Textes et preuves de la couche

> Les textes existent dans les quatre langues, et chaque règle a vu son test rouge une fois. Dans chaque tâche, les specs s'écrivent avant le code et se voient d'abord rouges.

1. `netWorth.separatedGuide.*` (titre accessible, scènes `title` / `body` / `example`, échantillon « Compte commun », « Loyer », « Ta part », `next`, `skip`, `done`, `stepOf`, `help`), `currentMonth.reconcile.valuesNotice.{withDefault,withoutDefault,done}`, `netWorth.transfer.subtitle` dans `fr.json`, `en.json`, `de.json`, `it.json` (table « UI text » de `planner-notes.md`) ; réutiliser `budget.separatedAccount.badge`, `dashboard.availableToSpend` et `movementEffect.available.same`.
2. Casser une fois puis rétablir : l'ouverture sans lire la clé ; la clé écrite à la fermeture au lieu de l'ouverture (le cas « lien puis passage sur non » doit rougir) ; la garde d'une seule fin ; `followedBefore` lu après `#saveLinks` sur une copie mise à jour ; `'mark'` qui n'écrit pas la clé ; le sous-titre sur une ligne de création.
3. `cd frontend && pnpm run typecheck:spec && pnpm exec ng test --include 'src/app/feature/net-worth/**' --include 'src/app/pattern/reconcile-accounts/**' --include 'src/app/core/**'` (une à une si `ng test` refuse plusieurs `--include`), puis `pnpm exec ng build` et `pnpm exec playwright test tests/features/account-reconciliation.spec.ts` (port 4200 libre : l'e2e lance son propre serveur et refuse un port pris, `frontend/playwright.config.ts:76-79`) ; `pnpm test:lexicon` à la racine.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | `SEPARATED_GUIDE_SEEN` et `RECONCILE_VALUES_NOTICE_SEEN` existent avec le scope `app` ; une déconnexion ne les efface pas. |
| 2    | Les figures valent 1 600, 1 500 et 3 100 à partir de 3 000, 4 000, 2 400 et 1 500. |
| 3    | Le guide montre les trois scènes du ticket, « Passer » partout, « Compris » à la fin ; une ouverture envoie `viewed` puis exactement une fin ; sous mouvements réduits chaque scène est dans son état final ; chaque exemple se lit en une phrase. |
| 4    | Le premier passage sur non ouvre le guide une fois sur l'appareil, en création comme en modification ; le lien l'ouvre à tout moment ; le formulaire reste tel quel et rien n'est enregistré ; flag éteint, rien de tout cela. |
| 5    | La première comparaison terminée avec un compte suivi montre le message (texte selon le compte par défaut) jusqu'à « Compris », une fois par appareil ; sinon la comparaison se ferme comme avant ; specs et e2e verts. |
| 6    | « Note un virement déjà fait à ta banque. Je n'envoie pas d'argent. » sous « Noter un virement » et « Modifier le virement », jamais sous une ligne de création ni à la suppression. |
| 7    | Les clés existent en fr, en, de, it ; chaque cassure fait échouer une spec ; specs, `ng build`, e2e et `pnpm test:lexicon` verts. |
