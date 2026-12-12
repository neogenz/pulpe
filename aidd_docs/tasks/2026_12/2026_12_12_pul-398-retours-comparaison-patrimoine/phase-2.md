---
status: pending
---

# Instruction: Phase 2 — Web : bouton « Comparer avec mes comptes », toggle « J'ai / Je dois », coche réversible sans saut automatique

## Architecture projection

```txt
.
├── shared/
│   └── src/
│       └── calculators/
│           ├── account-reconciliation.ts ✏️
│           └── account-reconciliation.spec.ts ✏️
├── ios/
│   ├── Pulpe/
│   │   └── Features/
│   │       └── CurrentMonth/
│   │           └── Reconciliation/
│   │               └── AccountReconciliation.swift ✏️
│   └── PulpeTests/
│       └── Features/
│           └── CurrentMonth/
│               └── AccountReconciliationTests.swift ✏️
├── docs/
│   └── BUSINESS_RULES.md ✏️
└── frontend/
    ├── e2e/
    │   └── tests/
    │       └── features/
    │           └── account-reconciliation.spec.ts ✏️
    └── projects/
        └── webapp/
            ├── public/
            │   └── i18n/
            │       ├── fr.json ✏️
            │       ├── en.json ✏️
            │       ├── de.json ✏️
            │       └── it.json ✏️
            └── src/
                └── app/
                    ├── feature/
                    │   ├── budget/
                    │   │   └── budget-details/
                    │   │       ├── budget-details-page.html ✏️
                    │   │       ├── budget-details-page.ts ✏️
                    │   │       └── budget-details-page.spec.ts ✏️
                    │   └── current-month/
                    │       ├── current-month.ts ✏️
                    │       ├── current-month.spec.ts ✏️
                    │       └── services/
                    │           ├── dashboard-store.ts ✏️
                    │           └── dashboard-store.spec.ts ✏️
                    └── pattern/
                        └── reconcile-accounts/
                            ├── reconcile-accounts-dialog.html ✏️
                            ├── reconcile-accounts-dialog.service.spec.ts ✏️
                            ├── reconcile-accounts-dialog.ts ✏️
                            ├── reconcile-accounts-dialog.spec.ts ✏️
                            ├── reconcile-accounts-step.ts ✏️
                            ├── reconcile-accounts-step.spec.ts ✏️
                            ├── reconcile-compare-step.ts ✏️
                            └── reconcile-compare-step.spec.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Specs Vitest du dialogue avec un registre (`ledger`) qui a trois éléments non cochés (Assurance, Essence, Pharmacie, comme l'e2e `account-reconciliation.spec.ts:610`) et un élément déjà coché avant l'ouverture ; app locale avec le compte de test staging de PUL-388 | comparaison sur l'écran `suggestions` | cli |
| Happy path | Taper « Essence » | `checkItem` appelé une fois, la ligne reste à son index avec `aria-checked="true"`, le focus reste dessus, l'écart et « X trouvés » bougent (CA5, CA11) | browser |
| Happy path | Retaper « Essence » | `uncheckItem` appelé une fois, la ligne reste, `aria-checked="false"`, chiffres recalculés (CA6) | browser |
| Happy path | Cocher jusqu'à écart 0, plus aucune suggestion non cochée | l'écran reste `suggestions` ; bouton « C'est bon, pareil des deux côtés » ; un clic mène à `matched` (CA8, CA9) | browser |
| Edge case | Écart restant puis « Continuer » | écran calculé par `comparisonScreen` sans la liste : `smallGap`, `salaryEarly`, `largeGap` ou `moreOnAccounts` selon le cas (CA9) | browser |
| Edge case | Élément coché avant l'ouverture | jamais dans la liste, jamais décochable (CA7) | browser |
| Edge case | `checkItem` / `uncheckItem` refusé (store en échec, réseau coupé) | l'état affiché revient à celui d'avant, message d'erreur existant (`openMutationErrorSnackbar` ou refus du store de l'Accueil) (CA10) | browser |
| Edge case | Ligne d'un mois précédent (`row.month !== null`, `#checkEarlier`) cochée puis décochée | mêmes comportements que CA5 à CA11 (CA12) | browser |
| Edge case | Double tap pendant une écriture | un seul appel (garde `isBusy()` conservé) | cli |
| Edge case | Fermer la fenêtre après des coches et décoches puis rouvrir | les coches restent sur le serveur et dans le budget (CA10) | browser |
| Teardown | Remettre les éléments du compte de test dans leur état de départ (décocher à la main ce qui a été coché pour le test) | budget de test inchangé | browser |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Verdict + chiffres : Banque · Pulpe coché │
│     · écart · « X trouvés »                   │
├──────────────────────────────────────────────┤
│ (2) Phrase d'appel (leadExpense / leadIncome) │
│ ┌──────────────────────────────────────────┐ │
│ │ (3) ☑ Essence ............... 60 (cochée) │ │
│ │ (3) ☐ Assurance ............ 120          │ │
│ │ (3) ☑ Pharmacie ............. 30 (cochée) │ │
│ └──────────────────────────────────────────┘ │
│ (4) « Voir les N autres à cocher »            │
├──────────────────────────────────────────────┤
│ (5) Laisser comme ça · Aucun … ne correspond  │
│     · [Continuer] ou [C'est bon, pareil …]    │
└──────────────────────────────────────────────┘
```

1. Verdict et chiffres, recalculés en direct à chaque coche ou décoche.
2. Phrase d'appel, inchangée.
3. Une ligne par suggestion : `role="checkbox"`, état réel, une ligne touchée dans cette comparaison garde sa place.
4. Lien vers les autres éléments à cocher, inchangé.
5. Pied de la fenêtre : boutons actuels, plus le bouton explicite de sortie de la liste (disposition selon la réponse de Maxime à Q1).

## Tasks to do

### `1)` Centrer le bouton « Comparer avec mes comptes » (CA1)

> Le bouton prend la largeur de son icône et de son libellé, centré sous les pastilles.

1. Préparer le worktree (il n'a ni `node_modules` ni `frontend/.env`) : `pnpm install` à la racine, puis `./sync-env.sh` (copie les `.env` du workspace principal ; le lire avant de le lancer).
2. Dans `budget-details-page.html:129-137`, ajouter `class="self-center"` au bouton `data-testid="budget-reconcile-button"` (enfant direct de la colonne `flex flex-col gap-8`, ligne 1), sans autre changement.
3. Dans `budget-details-page.spec.ts`, ajouter « le bouton Comparer avec mes comptes est centré à la largeur de son contenu » (classe présente) ; vérifier à la main à 1280×800 et 375×812 que rien d'autre ne bouge (captures avant / après).

### `2)` Remplacer le toggle fait main par le `mat-button-toggle-group` du formulaire de compte (CA2, CA3, CA4)

> Le choix « J'ai / Je dois » d'une ligne tapée à la main se lit sans couleur, au clavier et au lecteur d'écran.

1. Dans `reconcile-accounts-step.ts:160-180`, remplacer le `role="radiogroup"` fait main et ses `input type="radio"` par un `mat-button-toggle-group` identique à `asset-form-dialog.ts:161-175` (`[value]="row.side"`, `(change)="update(row.id, { side: $event.value })"`, `[attr.aria-label]` = clé existante `currentMonth.reconcile.accounts.side`, options `own` / `owe` en `class="flex-1"`), en gardant les `data-testid` `reconcile-side-own-radio` / `reconcile-side-owe-radio` sur les `mat-button-toggle`.
2. Supprimer `segmentClass()` (lignes 285-289) ; garder `pillClass()` pour la pastille en lecture seule des lignes issues de Mon patrimoine (CA4) ; importer `MatButtonToggleModule`.
3. Dans `reconcile-accounts-step.spec.ts`, adapter les tests du choix de côté et ajouter : rôles `radiogroup` / `radio`, `aria-checked` sur l'option choisie, flèche droite change l'option ; `grep -n "segmentClass\|has-checked:bg-financial-expense-light" reconcile-accounts-step.ts` ne renvoie rien.
4. Vérifier à la main le contraste texte / fond ≥ 4.5:1 en clair et en sombre (outil de contraste du navigateur) et la coche visible.

### `3)` Ajouter `onList` à `comparisonScreen` et à son jumeau Swift, même commit (CA8)

> Tant que l'utilisateur est sur la liste, la règle partagée renvoie `suggestions`, quel que soit l'écart.

1. Dans `shared/src/calculators/account-reconciliation.ts:521`, ajouter l'entrée facultative `onList?: boolean` (défaut `false`, pour qu'Android compile sans changement jusqu'à la phase 8) et une première ligne `if (input.onList) return 'suggestions'` avant `gap === 0` ; mettre à jour le commentaire de tête de la table (« spec.md §4.3 »).
2. Dans `account-reconciliation.spec.ts`, ajouter : `onList: true` avec écart 0 → `suggestions` ; `onList: true` sans candidat → `suggestions` ; `onList: false` → table actuelle inchangée. Casser la règle une fois (retirer la ligne) pour voir ces tests échouer.
3. Miroir 1:1 dans `ios/Pulpe/Features/CurrentMonth/Reconciliation/AccountReconciliation.swift:300-308` (paramètre `onList: Bool = false`) et cas identiques dans `ios/PulpeTests/Features/CurrentMonth/AccountReconciliationTests.swift` à côté de `comparisonScreen_followsTheTable` (:376) ; lancer `xcodebuild test ... -only-testing:PulpeTests/AccountReconciliationTests` et lire le nombre de tests exécutés (> 0).
4. `pnpm build:shared` puis `cd shared && pnpm test`.

### `4)` Garder les lignes touchées dans la liste et les rendre décochables (CA5, CA6, CA7, CA11, CA12)

> Une ligne cochée pendant cette comparaison reste à sa place, affichée selon son état réel, et se décoche d'un nouveau tap.

1. Dans `reconcile-compare-step.ts`, ajouter à `SuggestionRow` `checked: boolean`, et une fonction pure exportée `suggestionList(ranked, touched)` : chaque ligne touchée (id, source, index au moment du premier tap, données de la ligne) garde son index, les suggestions classées non touchées remplissent les autres places dans leur ordre, sans doublon ; `checked` vient du registre de la page (`checkedAt` de la Prévision ou du mouvement) ; pour une ligne d'un mois précédent, de la dernière écriture réussie retenue dans les lignes touchées (voir tâche 5.3).
2. `buildComparison` reçoit `touched` et `onList` dans `ComparisonInput`, passe `onList` à `comparisonScreen` et construit `suggestions` avec `suggestionList` ; `candidateCount` reste le nombre de suggestions non cochées.
3. Gabarit des lignes (`reconcile-compare-step.ts:521-590`) : `[attr.aria-checked]="row.checked"`, icône `check_circle` / `radio_button_unchecked` selon `row.checked` (et l'indicateur d'écriture en cours garde son rendu actuel), `[attr.aria-disabled]="isBusy()"` à la place de `[disabled]` avec un garde dans `pick()` pour que le focus reste sur la ligne ; retirer `#refocusAt` et l'`afterRenderEffect` (lignes 793-803) qui envoyaient le focus à la ligne suivante.
4. `pick(row)` émet `check` si `!row.checked`, sinon `uncheck` (nouvelle sortie `uncheck = output<SuggestionRow>()`).
5. Dans `reconcile-compare-step.spec.ts` : `suggestionList` (index gardé, trou rempli, sans doublon, ligne touchée décochée restée), `aria-checked` suit `checked`, le focus reste sur la ligne après coche et décoche, un élément coché avant l'ouverture n'apparaît jamais.

### `5)` Coche et décoche dans le dialogue, sans saut automatique (CA5 à CA12)

> Le dialogue écrit tout de suite, garde l'utilisateur sur la liste, et ne la quitte que sur un bouton explicite.

1. `ReconcileAccountsDialogData` (`reconcile-accounts-dialog.ts:137-163`) gagne `uncheckItem: (target: CheckTarget) => Promise<void>` (même contrat que `checkItem` : la page dit pourquoi en cas de refus) ; mettre à jour le commentaire de `ledger` (« a checked item leaves the suggestions » n'est plus vrai) ; ajouter `uncheckItem: vi.fn()` à la donnée typée de `reconcile-accounts-dialog.service.spec.ts:95` (sinon `typecheck:spec` casse).
2. Dans le dialogue : signal `#touched` (lignes touchées dans cette comparaison, avec leur index) et signal `#isOnList`, vrai dès que l'écran calculé devient `suggestions`, remis à faux par `dismiss()` et par le retour à l'étape 1 (`#goTo(1)`), passés à `buildComparison`.
3. `check(row)` (ligne 514) : ajoute la ligne à `#touched` avant l'écriture ; nouveau `uncheck(row)` symétrique qui appelle `data.uncheckItem` (mois de la page) ou, pour un mois précédent, `toggleBudgetLineCheck$` / `toggleTransactionCheck$` comme `#checkEarlier`. Pour un mois précédent, `#readEarlier()` (ligne 579) relit le serveur, qui ne renvoie que les éléments non pointés : la ligne touchée garde donc ses données dans `#touched`, et son état coché vient de la dernière écriture réussie (remis à l'état d'avant en cas d'échec) (CA10, CA12).
4. Bouton explicite (CA9) dans `reconcile-accounts-dialog.html`, cas `suggestions` (lignes 212-232) : « Continuer » quand l'écart reste, « C'est bon, pareil des deux côtés » quand l'écart vaut 0, qui appellent `dismiss()` ; « Laisser comme ça » et « Aucun … ne correspond » restent ; disposition et moment d'apparition selon la réponse de Maxime à Q1 (proposition par défaut : dès la première ligne touchée, en bouton rempli à la place principale).
5. « Continuer » réutilise `common.continue` (déjà « Continuer » / « Weiter ») ; nouvelle clé `currentMonth.reconcile.compare.sameBothSides` (« C'est bon, pareil des deux côtés ») en `fr` / `en` / `de` / `it` ; `slopcheck --strict` sur le texte FR.
6. Dans `reconcile-accounts-dialog.spec.ts` (`describe('suggestions')`, ligne 715) : coche gardée à sa place, décoche, écart et « X trouvés » recalculés, écran fixe à écart 0 et sans suggestion, « Continuer » mène à chacun des écrans `smallGap`, `salaryEarly`, `largeGap`, `moreOnAccounts`, « C'est bon » mène à `matched`, échec qui rend l'état d'avant, double tap pendant l'écriture = un seul appel, ligne d'un mois précédent (`describe('earlier months')`, ligne 2592). Casser une fois la garde `onList` pour voir un test échouer.

### `6)` Brancher la décoche sur les deux pages qui ouvrent la comparaison

> Le budget et l'Accueil savent décocher un élément de la comparaison avec leur mise à jour optimiste et leur retour arrière.

1. `budget-details-page.ts:261` : `uncheckItem` passe par `store.toggleTransactionCheck(id)` / `store.toggleCheck(id)` (bascules optimistes de `budget-details-store.ts:1421` et `:1478`) avec `openMutationErrorSnackbar` en cas d'échec ; corriger le commentaire « A suggestion is never checked: the toggle only checks it ».
2. `dashboard-store.ts` : ajouter `uncheckTransaction(id)` symétrique de `checkTransaction` (ligne 887 ; garde « en cours » et « déjà non coché », `#sendCheckToggle(id, null, checkedAt, 'currentMonth.updateError', 'transaction')`) ; `current-month.ts:1085` branche `uncheckItem` sur `uncheckTransaction` / `uncheckBudgetLine` (ligne 869) et `#notify(refusal, 'top')`.
3. Tests : `dashboard-store.spec.ts` (`uncheckTransaction` : écrit, ignore un élément non coché, rend l'état en cas d'échec), `budget-details-page.spec.ts` et `current-month.spec.ts` (le dialogue reçoit un `uncheckItem` qui appelle la bonne méthode).

### `7)` Adapter l'e2e et la règle métier, vérifier et commiter

> Les tests de bout en bout et la doc disent le nouveau comportement, et la phase se termine par un commit local.

1. `frontend/e2e/tests/features/account-reconciliation.spec.ts:610` : après les coches, l'écran reste sur la liste, puis « C'est bon, pareil des deux côtés » mène à l'écran « pareil des deux côtés » ; ajouter une décoche.
2. `docs/BUSINESS_RULES.md:22` : une phrase sur la coche réversible pendant la comparaison et l'absence de saut automatique.
3. Lancer `pnpm build:shared`, `cd shared && pnpm test`, `cd frontend && pnpm exec ng test --include "**/reconcile-*.spec.ts"`, puis les specs de `budget-details-page`, `current-month`, `dashboard-store`, `pnpm quality` et `cd frontend && pnpm exec playwright test e2e/tests/features/account-reconciliation.spec.ts`.
4. Jouer CA1 à CA12 et la partie comparaison de CA33 dans l'app locale (skill `verify` ou `dev-browser --headless`) à 1280×800 et 375×812, clair et sombre ; noter ce qui est joué à la main et ce que seuls les tests couvrent.
5. Commit local unique, sans push : `fix(webapp): coche réversible et bouton explicite dans la comparaison (PUL-398)` (inclut le jumeau Swift et ses tests).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | CA1 : à 1280×800 et 375×812, le bouton a la largeur de son icône et de son libellé, centré sous les pastilles, le reste de la page est identique à la capture d'avant. |
| 2 | CA2, CA3, CA4 : le choix est un `mat-button-toggle-group` au rendu de `asset-form-dialog.ts`, coche visible, contraste ≥ 4.5:1 en clair et sombre, Tab puis flèches / Espace, rôle radio et état coché annoncés ; plus de `segmentClass` ni `has-checked:bg-financial-expense-light` ; pastille en lecture seule inchangée. |
| 3 | `comparisonScreen({ onList: true, ... })` renvoie `suggestions` à écart 0 et sans candidat, la table d'avant est inchangée sans `onList`, en TypeScript et en Swift, tests verts et vus rouges une fois. |
| 4 | CA5, CA7, CA11 : une ligne touchée garde sa place et son état réel, `role="checkbox"` et `aria-checked` justes, le focus reste sur la ligne ; un élément coché avant l'ouverture n'est jamais listé. |
| 5 | CA6, CA8, CA9, CA10, CA12 : décoche écrite, chiffres recalculés, écran fixe sur la liste, « Continuer » / « C'est bon, pareil des deux côtés » mènent à l'écran calculé, boutons actuels présents, échec qui rend l'état d'avant avec le message existant, même chose pour un mois précédent. |
| 6 | Depuis le budget et depuis l'Accueil, décocher une ligne de la comparaison écrit sur le serveur et revient en arrière en cas d'échec. |
| 7 | e2e et specs verts, `pnpm quality` vert, CA1 à CA12 joués dans l'app réelle avec captures, `docs/BUSINESS_RULES.md:22` à jour, un seul commit local. |
