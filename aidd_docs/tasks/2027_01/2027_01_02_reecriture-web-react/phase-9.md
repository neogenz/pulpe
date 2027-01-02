---
status: pending
---

# Instruction: Patrimoine et comparaison des comptes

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
        │   ├── account-comparison/  ✅
        │   ├── budget-details/  ✏️
        │   ├── current-month/  ✏️
        │   └── net-worth/  ✅
        ├── pulpe/  ✏️
        └── routes/  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte courant, épargne, dette, compte en euros, compte partagé | Même valeur nette dans les deux apps | browser |
| Happy path   | Ajouter un compte puis un virement | Net, brut et dettes identiques à l'app actuelle | browser |
| Happy path   | Mener « Comparer avec mes comptes » jusqu'au bout | Même écart et mêmes lignes proposées que l'app actuelle | browser |
| Edge case    | Drapeau `net_worth` coupé | La page disparaît du menu et son adresse mène ailleurs | browser |
| Edge case    | Ajouter un compte à la main dans une comparaison de l'app actuelle, comparer sous `/v2/` | Ce compte est déjà proposé | browser |
| Edge case    | Taux de change indisponible | Le total dit qu'il est incomplet | browser |
| Edge case    | Compte partagé | Seule ta part compte | browser |
| Edge case    | Historique long | La suite se charge à la demande | browser |
| Edge case    | Comparaison sur un mois passé | Le bouton n'est pas proposé, comme aujourd'hui | browser |
| Teardown     | Supprimer comptes et virements créés | Valeur nette de départ | browser |

## Wireframe

```txt
┌────────────────────────────────────────────────────────┐
│ (1) Patrimoine                    aide    [ Ajouter ]  │
├────────────────────────────────────────────────────────┤
│ (2) Valeur nette : grand montant       brut, dettes    │
├────────────────────────────────────────────────────────┤
│ (3) D'où elle vient : graphique de flux                │
├───────────────────────────┬────────────────────────────┤
│ (4) Ce que j'ai           │ (5) Ce que je dois         │
│  compte, montant, part    │  dette, montant            │
├───────────────────────────┴────────────────────────────┤
│ (6) Comptes archivés                                   │
└────────────────────────────────────────────────────────┘
```

1. En-tête et ajout d'un compte.
2. Le montant qui compte, avec la note de change ou « incomplet ».
3. Graphique de flux, avec un texte équivalent.
4. Comptes et biens, chacun mène à son détail.
5. Dettes.
6. Repliés par défaut. La planche de la phase 1 gagne.

## Tasks to do

### `1)` Patrimoine et détail d'un compte

> Ce que j'ai, ce que je dois, et ce qui a bougé.

1. Partir de `android/src/features/net-worth/`.
2. Graphique de flux de beUI ; si ses libellés longs se chevauchent sur téléphone, garder l'affichage de la planche.
3. Virements, historique, comptes archivés, conversion.

### `2)` Comparer avec mes comptes

> Le parcours le plus délicat : il touche les mois et les comptes.

1. Partir des sept fichiers `reconcil*.ts` de `android/src/features/current-month/`, tests non comptés ; en cas de différence, le web gagne.
2. Garder la clé actuelle des comptes ajoutés à la main.

### `3)` Rebrancher les deux boutons

> Absents de `/v2/` depuis les phases 5 et 6.

1. Ouvrir la comparaison depuis Ce mois-ci et depuis le détail du mois en cours.

### `4)` Lancer les tests communs sur React

1. Ajouter à `react-ready.ts` : `net-worth`, `account-reconciliation`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Chaque compte du jeu de test affiche la même valeur dans les deux apps, euros compris |
| 2    | La même comparaison, menée dans chaque app, donne le même écart et crée les mêmes mouvements |
| 3    | Les deux boutons ouvrent la comparaison du mois en cours |
| 4    | Les deux fichiers passent sur `react` et sur `angular` |
