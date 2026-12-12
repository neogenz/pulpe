---
status: pending
---

# Instruction: Phase 3 — Web (Angular) : virements `Budget ↔ Séparé`, `assetId` dans `+` / édition, libellés directionnels, note « hors budget » et i18n

## Architecture projection

```txt
.
└── frontend/
    └── projects/
        └── webapp/
            ├── public/
            │   └── i18n/
            │       ├── de.json ✏️
            │       ├── en.json ✏️
            │       ├── fr.json ✏️
            │       └── it.json ✏️
            └── src/
                └── app/
                    ├── pattern/
                    │   ├── account-picker/
                    │   │   ├── account-picker-field.ts ✏️
                    │   │   └── account-picker-field.spec.ts ✏️
                    │   └── movement-effect/
                    │       ├── movement-effect-block.ts ✏️
                    │       └── movement-effect-block.spec.ts ✏️
                    └── feature/
                        ├── net-worth/
                        │   ├── components/
                        │   │   ├── transfer-form-dialog.ts ✏️
                        │   │   └── transfer-form-dialog.spec.ts ✏️
                        │   └── services/
                        │       ├── net-worth-store.ts ✏️
                        │       └── net-worth-store.spec.ts ✏️
                        ├── current-month/
                        │   └── components/
                        │       ├── add-transaction-form.ts ✏️
                        │       ├── add-transaction-form.spec.ts ✏️
                        │       ├── add-transaction-form.schema.ts ✏️
                        │       └── add-transaction-form.schema.spec.ts ✏️
                        ├── budget/
                        │   └── budget-details/
                        │       ├── components/
                        │       │   └── edit-transaction-form/
                        │       │       ├── edit-transaction-form.ts ✏️
                        │       │       ├── edit-transaction-form.spec.ts ✏️
                        │       │       ├── edit-transaction-form.schema.ts ✏️
                        │       │       └── edit-transaction-form.schema.spec.ts ✏️
                        │       └── budget-line/
                        │           ├── create/
                        │           │   ├── dialog.ts ✏️
                        │           │   └── dialog.spec.ts ✏️
                        │           └── edit/
                        │               ├── dialog.ts ✏️
                        │               └── dialog.spec.ts ✏️
                        └── budget-templates/
                            └── details/
                                └── components/
                                    ├── edit-template-line-dialog.ts ✏️
                                    └── edit-template-line-dialog.spec.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Utilisateur connecté avec flag `net_worth` actif, Compte courant (CHF, budget), 3ème pilier (CHF, séparé), Compte EUR (budget) + Placement EUR (séparé), et budget du mois en cours | pages `Mon patrimoine` et `Budget` chargées avec données initiales | browser |
| Happy path | Ouvrir « Noter un virement » depuis Compte courant, saisir 4 500 CHF, choisir « Vers : 3ème pilier » | le sélecteur « Compté comme : Épargne (défaut) / Dépense » et la description préremplie « Virement vers 3ème pilier » apparaissent ; l'aperçu annonce le mois touché, son Disponible −4 500, Compte courant −4 500 et 3ème pilier +4 500 ; la validation crée la `Transaction` pointée et rafraîchit patrimoine + budget | browser |
| Happy path | Ouvrir « Noter un virement » depuis 3ème pilier, choisir « Vers : Compte courant », saisir 2 000 CHF | description préremplie « Virement de 3ème pilier », pas de sélecteur Épargne/Dépense, aperçu Disponible +2 000, 3ème pilier −2 000 et Compte courant +2 000 | browser |
| Happy path | Ouvrir `+` rapide (mouvement libre), choisir Épargne 4 500 CHF, « Pris sur : Compte courant », « Versée sur : 3ème pilier » | `ExpenseSuggestion` optionnelle visible sans bloquer, aperçu montre Disponible −4 500 + les deux comptes, la sauvegarde persiste `assetId` | browser |
| Happy path | Ouvrir en modification une `Transaction` libre `income` déjà liée (`assetId = 3ème pilier`) dans le détail du budget | le champ « Tiré de : 3ème pilier » est visible et éditable (changement ou effacement persisté) ; en création d'un Revenu libre dans `+`, aucun champ « Tiré de » n'apparaît | browser |
| Happy path | Ouvrir `+` rapide, « Nouvelle prévision » et « Modifier la ligne du modèle » et changer la nature (Dépense / Épargne / Revenu) | le libellé du compte principal passe de « Payé depuis » à « Pris sur » puis « Reçu sur » | browser |
| Happy path | Sélectionner `3ème pilier` (compte séparé) dans le compte principal d'un mouvement (Revenu puis Dépense) | le bloc d'impact affiche « Ton disponible ne bouge pas » + la note explicite « hors budget » (et en Revenu, l'indication d'utiliser Épargne/Dépense + « Versée sur ») | browser |
| Edge case | Virement `Budget ↔ Séparé` daté sur un mois sans budget existant ; ou deux comptes EUR avec budget CHF (taux présent puis taux absent) | sans budget : soumission bloquée + message explicite mentionnant le mois manquant ; en EUR : montant converti au taux du jour dans `TransactionCreate`, erreur explicite si taux indisponible | browser |
| Edge case | Modifier un `asset_transfer` même côté existant depuis l'historique d'un compte | « Vers » reste limité au même côté (pas de compte séparé si « De » est côté budget) | browser |
| Edge case | Exécuter `catalog-parity.spec.ts` et `pnpm test:lexicon` | parité exacte `fr`/`en`/`de`/`it`, zéro clé orpheline, zéro occurrence du mot « transaction » | cli |
| Teardown | Nettoyage des fixtures Vitest / suppression des mouvements de test | état initial rétabli | cli |

## Wireframe

```txt
┌──────────────────────────────────────────────────────────┐
│ (1) Titre : Noter un virement                       [✕]  │
├──────────────────────────────────────────────────────────┤
│ (2) Montant [ 4 500.00 CHF ]   Date [ 08/12/2026 ]       │
│ (3) De [ Compte courant ▾ ]    Vers [ 3ème pilier ▾ ]    │
├──────────────────────────────────────────────────────────┤
│ (4) Bloc inter-côtés (affiché seulement si Budget↔Séparé)│
│     Compté comme : [● Épargne] [ Dépense ]  (si Budget→) │
│     Description  : [ Virement vers 3ème pilier       ]   │
│     (ou erreur : « Aucun budget pour [mois année]… »)    │
├──────────────────────────────────────────────────────────┤
│ (5) Aperçu d'impact (mois cible + Compte courant + 3e p.)│
├──────────────────────────────────────────────────────────┤
│ (6) Footer : [ Annuler ]           [ Noter le virement ] │
└──────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────┐
│ (7) Formulaire mouvement (+ rapide / Prévision / Modèle) │
│     Nature : [ Dépense | ● Épargne | Revenu ]            │
│     Montant · Description                                │
│     Pris sur   [ Compte courant ▾ ]  (Payé depuis/Reçu)  │
│     Versée sur [ 3ème pilier ▾ ]     (libre hors Revenu) │
│     (8) Bloc d'impact + note « hors budget » si séparé   │
└──────────────────────────────────────────────────────────┘
```

1. En-tête du dialogue de virement (titre + fermeture).
2. Montant et date du virement (date plafonnée à aujourd'hui).
3. Sélecteurs « De » et « Vers » (les deux côtés en création, même côté en édition).
4. Section conditionnelle inter-côtés : nature `Épargne` (défaut) / `Dépense` uniquement pour `Budget → Séparé`, description préremplie modifiable, ou bandeau d'erreur si le mois de la date n'a pas de budget ou si le taux de change manque.
5. `MovementEffectBlock` affichant le mois ciblé (« Disponible de [mois] ») et l'évolution des deux comptes.
6. Actions du dialogue (désactivées si mois sans budget, taux manquant ou écriture en cours).
7. Formulaire de mouvement avec libellé directionnel du compte principal (`Payé depuis` / `Pris sur` / `Reçu sur`) et champ `Versée sur` / `Dette remboursée` (ou `Tiré de` éditable en modification d'un Revenu libre déjà lié).
8. `MovementEffectBlock` affichant la note explicite « hors budget » dès que le compte principal est séparé.

## Tasks to do

### `1)` Libellés directionnels dans `AccountPickerField` et note « hors budget » dans `MovementEffectBlock`

> Les composants partagés Web portent les libellés directionnels et la note « hors budget » pour tous les formulaires.

1. Dans `frontend/projects/webapp/src/app/pattern/account-picker/account-picker-field.ts`, lorsque `list() === 'account'` et `kind()` est fourni (et qu'aucun `labelKey` spécifique n'est forcé), dériver le libellé depuis `kind()` (`expense` → `Payé depuis`, `saving` → `Pris sur`, `income` → `Reçu sur`).
2. Passer `[kind]` au `<pulpe-account-picker-field>` principal dans `add-transaction-form.ts`, `edit-transaction-form.ts`, `budget-line/create/dialog.ts`, `budget-line/edit/dialog.ts` et `edit-template-line-dialog.ts`.
3. Dans `frontend/projects/webapp/src/app/pattern/movement-effect/movement-effect-block.ts`, ajouter les entrées nécessaires (ex. `separatedAccountName` / `isSeparatedAccount` + `isIncome` + `monthLabel` optionnel pour le virement inter-côtés) afin d'afficher sous « Ton disponible ne bouge pas » la note explicite « hors budget » (différenciée `income` vs `expense`/`saving`), visible et incluse dans la lecture `sr-only`.
4. Raccorder ces entrées depuis `add-transaction-form.ts`, `edit-transaction-form.ts`, `budget-line/create/dialog.ts`, `budget-line/edit/dialog.ts` et `edit-template-line-dialog.ts` (ajouter `[isIncome]` sur ce dernier).

### `2)` Ajouter `assetId` sur le `+` rapide et l'édition de mouvement libre (`Transaction`)

> Le `+` rapide permet « Versée sur / Dette remboursée » en Épargne/Dépense, et l'édition permet aussi de voir/modifier « Tiré de » sur un Revenu libre déjà lié.

1. Dans `add-transaction-form.schema.ts` et `add-transaction-form.ts` : ajouter `assetId: string | null`, afficher `<pulpe-account-picker-field list="counterpart">` + `<pulpe-expense-suggestion>` pour `expense`/`saving` libres (jamais en création de `income`), passer `[linkedId]` au sélecteur principal, réconcilier `assetId` via `injectKeptCounterpart()`, transmettre `assetId` dans `injectMovementEffect` et dans `TransactionCreate` quand `net_worth` est actif.
2. Dans `edit-transaction-form.schema.ts` et `edit-transaction-form.ts` : initialiser `assetId` depuis `tx.assetId ?? null` ; pour une transaction libre hors retrait d'objectif (`hasAccountField() && !tx.sourceSavingsGoalId`), afficher `<pulpe-account-picker-field list="counterpart">` pour `expense`/`saving` (+ `<pulpe-expense-suggestion>`), et pour `income` afficher `<pulpe-account-picker-field list="counterpart" kind="income">` **uniquement si `tx.assetId != null`** (éditable, permettant changement ou effacement) ; passer `[linkedId]` au sélecteur principal et réconcilier `assetId` via `injectKeptCounterpart()` lors des changements de nature ou de compte ; passer `assetId` dans `before`/`after` de `injectMovementEffect` et dans le patch `TransactionUpdate` (omettre `assetId` quand `tx.sourceSavingsGoalId != null`).

### `3)` Supporter les virements `Budget ↔ Séparé` dans `TransferFormDialog` et `NetWorthStore`

> À la création, un virement entre les deux côtés résout le budget du mois, convertit si nécessaire, affiche l'impact et crée une `Transaction` libre pointée.

1. Dans `transfer-form-dialog.ts` :
   - Passer `allowCrossSide: !isEditing` à `transferTo`, `keptTransferTo` et `transferToHint` (édition d'un `asset_transfer` existant reste même côté).
   - Détecter le mode inter-côtés (`from.separatedFromBudget !== to.separatedFromBudget`) : afficher « Compté comme : Épargne (défaut) / Dépense » pour `Budget → Séparé`, champ Description prérempli modifiable (*« Virement vers [Compte] »* / *« Virement de [Compte] »* avec `nameStartsWithVowel`), résoudre la période via `getBudgetPeriodForDate(date(), payDayOfMonth())` et lire la liste + les détails du budget cible via `BudgetApi` (`cachedResource` sur `BudgetApi.cache`).
   - Si aucun budget n'existe pour cette période : afficher l'erreur explicite et désactiver la validation.
   - Si `currency() !== baseCurrency()` : utiliser `injectLiveConversionPreview` / `CurrencyConverterService` pour la conversion FX (bloquer avec message explicite si le taux manque).
   - Calculer l'aperçu via `movementEffect` sur le budget cible (en affichant le mois touché) et émettre un `TransferWrite` de création de transaction pointée avec `transactionDate` et `checkedAt` alignés sur la date choisie (`now` pour aujourd'hui, `startOfDay(date)` pour un jour passé).
2. Dans `net-worth-store.ts`, ajouter la variante cross-side dans `TransferWrite`, appeler `BudgetApi.createTransaction$()` et invalider `BudgetApi.cache` (`['budget']`) en plus de `['assets']`.

### `4)` Mettre à jour les 4 catalogues i18n et exécuter les tests Web

> Les 4 langues sont alignées sans clé orpheline et toute la suite Web passe.

1. Mettre à jour `fr.json`, `en.json`, `de.json` et `it.json` (nouvelles clés directionnelles, note « hors budget », champs/erreurs de virement inter-côtés ; supprimer toute clé `netWorth.transfer.hint.*` devenue orpheline s'il y en a).
2. Mettre à jour et compléter les specs unitaires listées dans la projection.
3. Exécuter `cd frontend && pnpm test`, `pnpm build:frontend` (contrôle `strictTemplates`), `pnpm deps:check:frontend` et `pnpm test:lexicon`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `AccountPickerField` affiche `Payé depuis` (Dépense), `Pris sur` (Épargne) et `Reçu sur` (Revenu) sur les 5 formulaires de mouvement ; `MovementEffectBlock` affiche la note « hors budget » (visuellement et en `sr-only`) dès qu'un compte séparé est sélectionné comme compte principal. |
| 2 | Le `+` rapide permet de créer une Épargne/Dépense libre avec `Versée sur` / `Dette remboursée` (sans « Tiré de » en création de Revenu) ; l'édition d'une transaction libre permet d'éditer `assetId` y compris « Tiré de » sur un Revenu déjà lié ; une transaction allouée n'affiche pas le champ. |
| 3 | « Noter un virement » crée une `Transaction` pointée pour `Budget ↔ Séparé` (avec choix `Épargne` par défaut / `Dépense`, description préremplie modifiable, aperçu du mois cible, conversion FX EUR/CHF, blocage si mois sans budget) et invalide `assets` + `budget` ; l'édition d'un `asset_transfer` existant reste même côté. |
| 4 | `catalog-parity.spec.ts` (zéro clé orpheline, parité 4 langues), `pnpm test:lexicon`, les tests unitaires Web, `pnpm build:frontend` et `pnpm deps:check:frontend` passent tous au vert. |
