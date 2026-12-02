---
status: pending
---

# Instruction: Couche E : Android

## Architecture projection

```txt
.
└── android/src/
    ├── app/(main)/(tabs)/(home)/home.tsx ✏️
    ├── core/i18n/catalogs/
    │   ├── fr.json ✏️
    │   ├── en.json ✏️
    │   ├── de.json ✏️
    │   └── it.json ✏️
    └── features/
        ├── net-worth/
        │   ├── follow-accounts.ts ✏️
        │   └── follow-accounts.spec.ts ✏️
        └── current-month/
            ├── reconcile-linked-accounts.ts ✏️
            ├── reconcile-account-links.ts ✏️
            ├── reconcile-account-links.spec.ts ✏️
            ├── reconcile-draft.ts ✏️
            ├── reconciliation.ts ✏️
            ├── reconciliation.spec.ts ✏️
            └── components/
                ├── reconcile-accounts-sheet.tsx ✏️
                ├── reconcile-accounts-sheet.spec.tsx ✏️
                ├── reconcile-accounts-step.tsx ✏️
                ├── reconcile-add-account-sheet.tsx ✏️
                ├── reconcile-compare-step.tsx ✏️
                ├── reconcile-compare-step.spec.tsx ✏️
                ├── reconcile-linked-account-row.tsx ✏️
                ├── reconcile-separated-sheet.tsx ✅
                └── reconcile-separated-sheet.spec.tsx ✅
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 et 2 en place, `pnpm build:shared`, client Expo sur l'émulateur contre l'API locale (`adb reverse tcp:3000 tcp:3000` et `adb reverse tcp:54321 tcp:54321`), flag `net_worth` allumé, jeu d'essai du ticket | Accueil de novembre, solde pointé 5’000 | system |
| Happy path | Comparer : 25’000 sur Compte pro, « Choisir » → Chantier Dupont, « Comparer » (CA2, CA3) | « À la banque 25’000 », « Dont Chantier Dupont −20’000 », « Pour ton budget 5’000 », pas d'écart | system |
| Happy path | Ajouter puis retirer Compte commun (CA4) | 2’000 et « Tes comptes ont 3’000 de moins que Pulpe », puis 5’000 | system |
| Happy path | 22’000, Chantier choisi, pointer Carreleur proposé (CA8) | « Dont Chantier Dupont −17’000 », plus d'écart | system |
| Happy path | 24’940, Chantier choisi, noter l'écart (CA9, CA10) | Compte pro 4’940 dans Mon patrimoine, aucune photo ; disponible −60 | system |
| Edge case  | Flag éteint ou aucun compte séparé `own` actif en CHF (CA2) | question absente | system |
| Edge case  | Compte suivi séparé ; comparaison suivante ; brouillon restauré au verrouillage (CA1, CA6) | ni ligne ni prérempli, « · à la comparaison » disparu ; rien de choisi d'office ; le brouillon garde le choix de cette comparaison | system |
| Edge case  | Échec de l'écriture du suivi (CA9) | notice « Comparaison faite, mais je n'ai pas pu retenir tes comptes. » | system |
| Teardown   | `bun run supabase:reset` | jeu d'essai remis | system |

## Wireframe

```txt
┌───────────────────────────────────────┐   ┌───────────────────────────────────────┐
│ (1) Compte pro            [ 25000   ]  │   │ (5) Comptes séparés                    │
│     Ajouter un compte                  │   │ Coche ceux dont l'argent est sur un    │
│ (2) En tout                  25’000    │   │ compte que tu compares.                │
│ (3) Une partie de cet argent est à un  │   │ [x] Chantier Dupont         20’000     │
│     compte séparé ?        [Choisir]   │   │ [ ] Compte commun            3’000     │
│     Chantier Dupont                    │   │                          [ OK ]        │
│ (4)                       [Comparer]   │   └───────────────────────────────────────┘
└───────────────────────────────────────┘
┌───────────────────────────────────────┐
│ (6) Pareil des deux côtés              │
│ (7) À la banque              25’000    │
│     Dont Chantier Dupont    −20’000    │
│     Pour ton budget           5’000    │
│ (8) Dans Pulpe, déjà coché    5’000    │
│ (9) Propositions (Carreleur)           │
└───────────────────────────────────────┘
```

1. Lignes de solde du côté budget seulement (CA1), préremplies par les comptes suivis.
2. Bloc `reconcile-total` « En tout », inchangé.
3. La question et « Choisir » sous « En tout », seulement avec le flag et un compte séparé proposé (CA2) ; les noms choisis en dessous.
4. Pied d'étape existant.
5. `FormModal` « Comptes séparés » : `Checkbox.Item` de react-native-paper par compte (nom, valeur à jour), « OK » (CA7).
6. Titre d'écart d'aujourd'hui (CA4).
7. Remplace la `Figure` « Sur tes comptes » (écran d'écart et écran « Pareil ») quand au moins un compte est choisi (CA3).
8. `reconcile-in-pulpe`, inchangé.
9. Propositions du budget et des comptes choisis (CA8).

## Tasks to do

### `1)` Les listes par la fonction partagée (CA1, CA2, CA7)

> La comparaison ne propose jamais un compte séparé comme ligne de solde, et « Choisir » ne propose que les comptes séparés permis.

1. `useReconcileLinkedAccounts` : remplacer le filtre local par `accountChoices(assets, { list: 'reconcile', currency })` ; rendre `assets` = `own` + `owe`, et `separated`.
2. `seedRows` et `addableGroups` ne lisent que `assets`.
3. Specs de `reconcile-account-links.spec.ts` et du sheet : un compte séparé suivi n'est ni ligne ni prérempli ni ajoutable ; `separated` suit CA7 (builder `separatedAccounts()` de `core/testing/net-worth-accounts.ts`).

### `2)` La valeur à jour à l'ouverture et après chaque pointage (CA5, CA8)

> La déduction lit `latestValue` d'un `GET /v1/assets` refait à l'ouverture et après chaque pointage.

1. Le sheet refait la requête de fortune à l'ouverture.
2. Après `checksSettled()`, la refaire aussi : `invalidateAfterBudgetWrite` ne la marque que périmée, sans la relancer.
3. Les valeurs des comptes séparés se lisent dans les données de `useNetWorth` (données précédentes gardées pendant la relecture), à part des lignes de solde figées au premier rendu.
   - `useReconcileLinkedAccounts` rend `undefined` tant que `isFetching` : il ne peut pas servir de source à la déduction pendant une relecture.
   - Les lignes de solde restent figées comme aujourd'hui (`reconcile-accounts-sheet.tsx`, « a refetch never reshuffles them »).
4. `checkingId` n'est libéré qu'après cette relecture ; les comptes choisis restent l'intersection du choix et de `separated` relu.

### `3)` « Choisir » (CA2, CA4, CA6, CA7)

> Sous « En tout », la question ouvre une feuille où je coche les comptes séparés.

1. `reconcile-accounts-step.tsx` : sous `reconcile-total`, « Une partie de cet argent est à un compte séparé ? » et « Choisir », seulement si `separated` n'est pas vide (`linked` nul flag éteint) ; les noms choisis en dessous.
2. `reconcile-separated-sheet.tsx` (`FormModal`, `Checkbox.Item`) : titre « Comptes séparés », aide « Coche ceux dont l'argent est sur un compte que tu compares. », une case par compte (nom et `latestValue` au format de l'app), bouton « OK ».
3. Les ids choisis vivent dans l'état du sheet, et `reconcile-draft.ts` les garde pour la même comparaison seulement (CA6).
4. Spec du sheet nouveau : cocher, décocher, valeur affichée.

### `4)` L'étape de comparaison (CA3, CA4, CA5)

> Avec un compte choisi, « Sur tes comptes » laisse place à « À la banque », une ligne « Dont » par compte et « Pour ton budget ».

1. `buildComparison` reçoit `chosen` et appelle `bankBreakdown`.
   - `gap` et `compared` viennent de lui, et `record()` lit cet écart.
   - `matchedBreakdown` lit le solde pointé.
2. `reconcile-compare-step.tsx` : les trois lignes quand `deductions` n'est pas vide (valeur opposée au format signé, un découvert s'affiche en plus), sinon la `Figure` « Sur tes comptes ».
3. Specs de `reconciliation.spec.ts` et `reconcile-compare-step.spec.tsx` : CA3, CA4, sans choix.

### `5)` Les propositions des comptes choisis (CA8)

> Les mouvements non pointés des comptes choisis sont proposés et se pointent depuis la comparaison.

1. `home.tsx` : `reconcileMonth` porte aussi `loadedMonth.details.separatedAccounts`.
2. `buildComparison` passe `separated` (comptes choisis, mouvements de toutes les sections de `separatedAccounts`, devise, maintenant) à `rankedPointingCandidates`, qui garde seul ceux des comptes choisis.
3. Une proposition se retrouve par son id dans le budget ou ces sections ; `othersCount` compte les mêmes listes.
4. `useToggleCheck` pointe un mouvement séparé comme « À pointer » le fait déjà.
5. Spec du sheet : Carreleur proposé ; pointé et relu, plus d'écart.

### `6)` L'écart noté prend le compte par défaut (CA10)

> L'app n'envoie plus de compte vide pour l'écart.

1. `buildAdjustmentPayload` : retirer `accountId: null` et le paramètre `isNetWorthEnabled` s'il ne sert plus.
2. `reconciliation.spec.ts` s'inverse (flag allumé comme éteint : pas de `accountId`).
3. Spec du sheet : la requête postée n'a pas `accountId`.

### `7)` La comparaison n'enregistre plus les soldes (CA9)

> Terminer ne retient que les comptes suivis, sans montant.

1. `planAccountLinks` ne rend plus que `links` et `unlinks`, `followAccounts` n'appelle plus `recordAssetSnapshots`.
2. Retirer `home.reconcile.accounts.linkedCaption` (ligne liée) et `home.reconcile.accounts.add.fromNetWorthHint` dans les quatre catalogues.
3. `home.reconcile.followFailed` : « Comparaison faite, mais je n'ai pas pu retenir tes comptes. », traduit.
4. Inverser les specs de photos (`reconcile-account-links.spec.ts`, `follow-accounts.spec.ts`) ; ajouter la spec de la notice `reconcile-follow-error-notice`, absente aujourd'hui.
5. Casser une fois : remettre une photo dans le plan, la spec doit échouer.

### `8)` Preuves de la couche

> Les specs Android touchées passent sur l'état final.

1. `cd android && npx jest --runInBand --coverage=false src/features/current-month src/features/net-worth/follow-accounts.spec.ts`.
2. `cd android && pnpm quality` (type-check, lint, format) ; `pnpm test:lexicon` à la racine.
3. Rejouer CA1 à CA10 sur l'émulateur contre l'API locale (Test Scope), lecture de l'écran par `uiautomator dump` si besoin.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Un compte séparé n'est jamais ligne de solde, prérempli ni ajoutable ; « Choisir » ne liste que les comptes séparés `own` actifs en CHF. |
| 2    | Après Menuisier pointé hors comparaison, la ligne lit −15’000 ; après Carreleur pointé dedans, −17’000 sans fermer le sheet. |
| 3    | La question et « Choisir » apparaissent sous « En tout » avec le flag et un compte séparé, jamais sinon ; le brouillon garde le choix de la même comparaison, la suivante n'a rien de choisi. |
| 4    | 25’000 et Chantier : les trois lignes et pas d'écart ; avec Compte commun : 2’000 et « Tes comptes ont 3’000 de moins que Pulpe » ; sans choix : l'étape d'aujourd'hui. |
| 5    | 22’000 et Chantier : Carreleur proposé ; pointé, plus d'écart ; un mouvement d'un compte non choisi n'est jamais proposé. |
| 6    | La requête de l'écart ne porte jamais `accountId` ; noté, Compte pro passe à 4’940. |
| 7    | Terminer n'écrit aucune photo et garde le suivi ; les deux textes ont disparu ; l'échec affiche « … je n'ai pas pu retenir tes comptes. ». |
| 8    | Jest, `pnpm quality` (Android) et `test:lexicon` verts ; chaque critère rejoué est noté piloté à la main ou couvert par une spec. |
