---
status: pending
---

# Instruction: Détail d'un budget

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── frontend/
│   └── e2e/
│       └── config/
│           └── react-ready.ts  ✏️
└── web/
    └── src/
        ├── core/  ✏️
        ├── features/
        │   ├── budget-details/  ✅
        │   └── statement-import/  ✅
        ├── pulpe/  ✏️
        └── routes/  ✏️
```

C'est l'écran le plus lourd de l'app (13 600 lignes aujourd'hui) : trois PR, lire, écrire, importer.

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Mois avec prévisions, mouvements liés, « Hors prévisions », un dépassement et un report | Mêmes totaux dans les deux apps | browser |
| Happy path   | Ajouter une prévision, la modifier, la pointer | Totaux et reste identiques à l'app actuelle | browser |
| Happy path   | Importer un relevé | Les mouvements retenus sont enregistrés une seule fois | browser |
| Edge case    | Pointer une prévision qui a des mouvements non pointés | La question sur les mouvements liés (`docs/SCENARIOS.md` 5.8) | browser |
| Edge case    | Pointer, puis regarder les appels | Ni la liste des budgets ni l'historique ne sont relus (PUL-159) | browser |
| Edge case    | Étaler une dépense sur plusieurs mois | Chaque mois porte sa part | browser |
| Edge case    | Reporter une prévision au mois suivant | Elle quitte ce mois et apparaît dans le suivant | browser |
| Edge case    | Prévision dépassée | Ocre, avec le montant du dépassement | browser |
| Edge case    | « Hors prévisions » sur téléphone | Même titre, même compteur, même carte que sur ordinateur (PUL-87) | browser |
| Edge case    | Importer deux fois le même relevé | Les opérations sont marquées « Déjà importée » et rien n'est créé | browser |
| Teardown     | Supprimer les lignes créées | Totaux de départ | browser |

## Wireframe

```txt
┌────────────────────────────────────────────────────────┐
│ (1) ‹  mois  ›   période, description            menu  │
├────────────────────────────────────────────────────────┤
│ (2) Totaux, report, couvrir avec l'épargne             │
├────────────────────────────────────────────────────────┤
│ (3) Grille ou tableau    à pointer    tags    chercher │
├───────────────────────────┬────────────────────────────┤
│ (4) Prévision             │ Prévision                  │
│  montant, reste, coche    │  montant, reste, coche     │
├───────────────────────────┴────────────────────────────┤
│ (5) Hors prévisions, comptes séparés                   │
├────────────────────────────────────────────────────────┤
│                       (6) [ Ajouter une prévision ]    │
└────────────────────────────────────────────────────────┘
```

1. Passer d'un mois à l'autre ; le menu supprime un mois futur.
2. Vue d'ensemble du mois.
3. Affichage et filtres, gardés d'une visite à l'autre.
4. Prévisions par nature, avec leurs mouvements.
5. Ce qui n'entre dans aucune prévision.
6. Bouton fixe. La planche de la phase 1 gagne.

## Tasks to do

### `1)` Lire un mois

> Grille, tableau, filtres et totaux.

1. Partir de `android/src/features/budget-details/` pour les sélections et les effets sur le mois.
2. Calculer avec les formules de `pulpe-shared`, sans en réécrire une.
3. Une seule présentation de « Hors prévisions » pour téléphone et ordinateur (PUL-87).

### `2)` Modifier un mois

> Chaque écriture s'affiche tout de suite et revient en arrière si elle échoue.

1. Ajouter, modifier, supprimer, pointer avec ses mouvements, étaler, reporter, couvrir avec l'épargne.
2. Un pointage ne relit que ce qu'il change (PUL-159).
3. N'envoyer les tags d'une prévision que s'ils ont changé (PUL-428).

### `3)` Importer un relevé

> Derrière le même drapeau qu'aujourd'hui, `transaction_import`.

1. Le serveur lit le fichier et reconnaît ce qui est déjà importé : reprendre son aperçu, ses états et ses erreurs.
2. Garder les rattachements suggérés, à accepter, changer ou refuser avant d'enregistrer.

### `4)` Lancer les tests communs sur React

1. Ajouter à `react-ready.ts` : `budget-lines`, `budget-line-currency-conversion`, `live-conversion-preview`, `budget-line-spread-creation`, `budget-month-navigation`, `envelope-balance`, `envelope-check-cascade`, `transaction-check-independence`, `tags-history`, `statement-import`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Sur trois mois réels du compte de test, chaque total est identique au centime dans les deux apps |
| 2    | Un refus du serveur sur chaque écriture ramène l'écran à l'état d'avant, et pointer ne déclenche aucun appel à la liste des budgets |
| 3    | Un relevé importé deux fois ne crée rien la seconde fois |
| 4    | Les dix fichiers passent sur `react` et sur `angular` |
