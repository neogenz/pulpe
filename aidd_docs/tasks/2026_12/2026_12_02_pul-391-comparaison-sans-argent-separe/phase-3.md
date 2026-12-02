---
status: pending
---

# Instruction: Couche C : web

## Architecture projection

```txt
.
└── frontend/projects/webapp/
    ├── public/i18n/
    │   ├── fr.json ✏️
    │   ├── en.json ✏️
    │   ├── de.json ✏️
    │   └── it.json ✏️
    └── src/app/
        ├── feature/current-month/
        │   ├── current-month.ts ✏️
        │   └── current-month.spec.ts ✏️
        ├── feature/budget/budget-details/
        │   ├── budget-details-page.ts ✏️
        │   └── budget-details-page.spec.ts ✏️
        └── pattern/reconcile-accounts/
            ├── reconcile-accounts-dialog.service.ts ✏️
            ├── reconcile-accounts-dialog.service.spec.ts ✏️
            ├── reconcile-accounts-dialog.ts ✏️
            ├── reconcile-accounts-dialog.html ✏️
            ├── reconcile-accounts-dialog.spec.ts ✏️
            ├── reconcile-accounts-step.ts ✏️
            ├── reconcile-accounts-step.spec.ts ✏️
            ├── reconcile-compare-step.ts ✏️
            ├── reconcile-compare-step.spec.ts ✏️
            ├── reconcile-account-links.ts ✏️
            ├── reconcile-account-links.spec.ts ✏️
            ├── reconcile-add-account-sheet.ts ✏️
            ├── reconcile-add-account-sheet.spec.ts ✏️
            ├── reconcile-separated-sheet.ts ✅
            └── reconcile-separated-sheet.spec.ts ✅
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 et 2 en place, `pnpm build:shared`, flag `net_worth` allumé, jeu d'essai du ticket sur l'API locale | Accueil de novembre, solde pointé 5’000 | browser |
| Happy path | Ouvrir « Comparer avec mes comptes », taper 25’000 pour Compte pro, « Choisir » → Chantier Dupont, « Comparer » (CA2, CA3) | « À la banque 25’000 », « Dont Chantier Dupont −20’000 », « Pour ton budget 5’000 », pas d'écart | browser |
| Happy path | Cocher aussi Compte commun, puis le décocher (CA4) | ligne « Dont Compte commun −3’000 », 2’000 et « Tes comptes ont 3’000 de moins que Pulpe » ; puis 5’000, plus d'écart | browser |
| Happy path | 22’000 tapés, Chantier choisi, Carreleur non pointé (CA8) | Carreleur proposé ; pointé : « Dont Chantier Dupont −17’000 », plus d'écart | browser |
| Happy path | 24’940 tapés, Chantier choisi, noter l'écart, terminer (CA9, CA10) | Mon patrimoine : Compte pro 4’940, aucune photo de 24’940 ; disponible −60 | browser |
| Edge case  | Flag éteint, ou aucun compte séparé `own` actif en CHF (CA2) | question absente ; l'étape 2 reste celle d'aujourd'hui | browser |
| Edge case  | Compte suivi séparé, puis comparaison suivante (CA1, CA6) | ni ligne de solde ni prérempli ; « · à la comparaison » disparu ; rien de choisi d'office | browser |
| Edge case  | Échec de l'écriture du suivi à la fin (CA9) | « Comparaison faite, mais je n'ai pas pu retenir tes comptes. » | browser |
| Teardown   | `bun run supabase:reset` | jeu d'essai remis | system |

## Wireframe

```txt
┌───────────────────────────────────────┐   ┌───────────────────────────────────────┐
│ Étape 1 sur 2                          │   │ (5) Comptes séparés                    │
│ (1) Compte pro            [ 25000   ]  │   │ Coche ceux dont l'argent est sur un    │
│     + Ajouter un compte                │   │ compte que tu compares.                │
│ (2) En tout                  25’000    │   │ [x] Chantier Dupont         20’000     │
│ (3) Une partie de cet argent est à un  │   │ [ ] Compte commun            3’000     │
│     compte séparé ?        [Choisir]   │   │                          [ OK ]        │
│     Chantier Dupont                    │   └───────────────────────────────────────┘
│ (4)                       [Comparer]   │
└───────────────────────────────────────┘
┌───────────────────────────────────────┐
│ Étape 2 sur 2                          │
│ (6) Pareil des deux côtés              │
│ (7) À la banque              25’000    │
│     Dont Chantier Dupont    −20’000    │
│     Pour ton budget           5’000    │
│ (8) Dans Pulpe, déjà coché    5’000    │
│ (9) Propositions à cocher (Carreleur)  │
└───────────────────────────────────────┘
```

1. Lignes de solde : comptes du budget seulement (CA1), préremplies par les comptes suivis.
2. « En tout » : le total tapé, inchangé.
3. La question et « Choisir », sous « En tout », seulement avec le flag et au moins un compte séparé proposé (CA2) ; les noms choisis en dessous.
4. Pied d'étape existant.
5. Feuille « Choisir » : cases à cocher, nom et valeur à jour, « OK » (CA7).
6. Titre d'écart d'aujourd'hui (CA4).
7. Remplace « Sur tes comptes » quand au moins un compte est choisi (CA3), dans l'écran d'écart comme dans « Pareil des deux côtés ».
8. Le solde pointé, inchangé.
9. Propositions : celles du budget et les mouvements des comptes choisis (CA8).

## Tasks to do

### `1)` Les listes par la fonction partagée (CA1, CA2, CA7)

> La comparaison ne propose jamais un compte séparé comme ligne de solde, et « Choisir » ne propose que les comptes séparés permis.

1. `reconcile-accounts-dialog.service.ts` `#readNetWorth` : remplacer le filtre local par `accountChoices(assets, { list: 'reconcile', currency })` ; `items` = `own` + `owe`, nouveau `separated` dans `ReconcileNetWorth`.
2. Le prérempli (`#followed`, `#initialRows`) et la feuille d'ajout (`offers`) ne lisent que `items`.
3. Spec du service : un compte séparé n'est ni dans `items` ni prérempli ; `separated` suit CA7.

### `2)` La valeur à jour à l'ouverture et après chaque pointage (CA5, CA8)

> La déduction lit `latestValue` d'un `GET /v1/assets` fait après l'ouverture et après chaque pointage.

1. Lire la fortune sans valeur en cache à l'ouverture.
2. Après chaque `data.checkItem` résolu, la relire et mettre à jour les comptes de la boîte avant de rendre la main (`checkingId` remis à `null` après la relecture).
3. Les comptes choisis restent l'intersection de l'état choisi et de `separated` relu.

### `3)` « Choisir » (CA2, CA4, CA6, CA7)

> Sous « En tout », la question ouvre une feuille où je coche les comptes séparés.

1. `reconcile-accounts-dialog.html` : sous `.total-row`, « Une partie de cet argent est à un compte séparé ? » et le bouton « Choisir », rendus seulement si `separated` n'est pas vide (`netWorth` nul flag éteint) ; les noms choisis séparés par une virgule en dessous.
2. `reconcile-separated-sheet.ts` ouvert par `ReconcileSheet.open` : titre « Comptes séparés », aide « Coche ceux dont l'argent est sur un compte que tu compares. », une case par compte (nom et `latestValue` au format de l'app, libellé accessible « {nom}, {valeur} »), bouton « OK ».
3. Les ids choisis vivent dans un signal de la boîte, jamais dans le stockage : une nouvelle comparaison commence sans choix (CA6).
4. Specs : la feuille coche et décoche, la question est absente sans compte séparé et flag éteint.

### `4)` L'étape de comparaison (CA3, CA4, CA5)

> Avec un compte choisi, « Sur tes comptes » laisse place à « À la banque », une ligne « Dont » par compte et « Pour ton budget ».

1. `buildComparison` reçoit `chosen` (les `Asset` choisis) et appelle `bankBreakdown` : `gap` et `compared` viennent de lui ; `onAccounts` = `bank` ; `realized` reste le solde pointé ; `matchedBreakdown` lit `realized`.
2. Le template montre « À la banque », « Dont {nom} » (valeur opposée au format signé, un découvert s'affiche en plus) et « Pour ton budget » quand `deductions` n'est pas vide, dans l'écran d'écart comme dans « Pareil des deux côtés » ; sinon « Sur tes comptes » comme aujourd'hui.
3. Specs de `buildComparison` et du composant sur CA3, CA4, sans choix.

### `5)` Les propositions des comptes choisis (CA8)

> Les mouvements non pointés des comptes choisis sont proposés et se pointent depuis la comparaison.

1. `current-month.ts` et `budget-details-page.ts` : `ledger` de la boîte porte aussi `separatedAccounts` du mois, lu dans leur store.
2. `buildComparison` passe à `rankedPointingCandidates` l'argument `separated` : comptes choisis, mouvements de toutes les sections de `separatedAccounts`, devise du budget, maintenant ; la fonction partagée garde seule ceux des comptes choisis.
3. Une proposition se retrouve par son id dans le budget ou dans ces sections ; « autres à cocher » compte les mêmes listes.
4. `checkItem` pointe un mouvement séparé par le pointage que « À pointer » utilise déjà (story 1).
5. Spec de la boîte : Carreleur proposé, pointé, déduction relue à 17’000, plus d'écart.

### `6)` L'écart noté prend le compte par défaut (CA10)

> Les deux pages n'envoient plus de compte vide pour l'écart.

1. `current-month.ts` `#recordAdjustment` et `budget-details-page.ts` : retirer la clé `accountId: null`.
2. Specs « CA2, CA44 » des deux pages : flag allumé comme éteint, la requête ne porte pas `accountId`.

### `7)` La comparaison n'enregistre plus les soldes (CA9)

> Terminer ne retient que les comptes suivis, sans montant.

1. `planAccountLinks` ne rend plus que `links` et `unlinks`, `#writeLinks` n'appelle plus `recordSnapshots$`.
2. Retirer `linkedCaption` (étape 1) et `fromNetWorthHint` (feuille d'ajout) et leurs clés dans les quatre langues.
3. `balancesNotSaved` : « Comparaison faite, mais je n'ai pas pu retenir tes comptes. », traduit en en/de/it.
4. Inverser les specs de photos (`reconcile-account-links.spec.ts`, « balances in « Mon patrimoine » » de la boîte).
5. Casser une fois : remettre un `snapshots` dans le plan, la spec doit échouer.

### `8)` Preuves de la couche

> Les specs web touchées passent sur l'état final.

1. `cd frontend && pnpm exec ng test --include "**/reconcile-*.spec.ts" --include "**/current-month.spec.ts" --include "**/budget-details-page.spec.ts"` (vider `.vite` si une spec lit l'ancien `pulpe-shared`).
2. `cd frontend && pnpm exec ng build` (templates stricts) et `pnpm exec prettier --check` sur les fichiers touchés ; `pnpm test:lexicon` à la racine.
3. Rejouer CA1 à CA10 dans le navigateur contre l'API locale (Test Scope).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Un compte séparé n'est jamais ligne de solde, prérempli ni offert par « Ajouter un compte » ; « Choisir » ne liste que les comptes séparés `own` actifs en CHF. |
| 2    | Après le pointage de Menuisier hors comparaison, la comparaison affiche « Dont Chantier Dupont −15’000 » ; après Carreleur pointé dedans, −17’000 sans recharger la page. |
| 3    | La question et « Choisir » apparaissent sous « En tout » avec le flag et un compte séparé, jamais sinon ; cocher puis « OK » liste les noms ; une nouvelle comparaison n'a rien de choisi. |
| 4    | 25’000 et Chantier : « À la banque 25’000 », « Dont Chantier Dupont −20’000 », « Pour ton budget 5’000 », pas d'écart ; avec Compte commun : 2’000 et « Tes comptes ont 3’000 de moins que Pulpe » ; sans choix : l'étape d'aujourd'hui. |
| 5    | 22’000 et Chantier : Carreleur proposé ; pointé, plus d'écart ; un mouvement de Compte commun non choisi n'est jamais proposé. |
| 6    | La requête de l'écart ne porte jamais `accountId` ; noté, Compte pro passe à 4’940 et le disponible baisse de 60. |
| 7    | Terminer n'écrit aucune photo et garde le suivi ; les deux textes ont disparu ; l'échec affiche « … je n'ai pas pu retenir tes comptes. ». |
| 8    | Les specs, `ng build`, `prettier --check` et `test:lexicon` sont verts ; chaque critère rejoué est noté piloté à la main ou couvert par une spec. |
