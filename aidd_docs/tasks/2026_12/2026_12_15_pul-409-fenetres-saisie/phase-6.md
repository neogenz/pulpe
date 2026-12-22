---
status: done
---

# Instruction: iOS, résumé et virement

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Features/
    │   │   └── NetWorth/
    │   │       ├── TransferFormDraft.swift ✏️
    │   │       └── TransferFormSheet.swift ✏️
    │   └── Shared/
    │       └── Components/
    │           └── ImpactBlock.swift ✏️
    └── PulpeTests/
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Simulateur, compte seed, « Noter un virement » | Feuille ouverte | system |
| Happy path | Lire le résumé d'un virement de 43 | Lignes par compte en colonnes avec −43 et +43 | system |
| Happy path | Bouton d'inversion | « De » et « Vers » échangés | system |
| Edge case | Édition d'un virement dont le « Vers » enregistré est archivé | Bouton grisé | system |
| Edge case | Inversion budget → compte séparé | Choix « Compté comme » retiré | system |
| Happy path | Basculer Épargne ou Dépense | Ligne « Compté dans … » qui change | system |
| Edge case | Solde négatif, clair et sombre | Ambre, contraste ≥ 4,5:1 | system |

## Tasks to do

### `1)` Résumé

> Même rendu que le web, avec les jetons iOS existants (`ImpactBlock`, `AccountLine`).

1. Variation signée par compte, colonnes alignées, solde négatif en ambre, ligne « Compté dans … ».

### `2)` Virement

> Même bouton et même piège que le web.

1. Bouton `arrow.up.arrow.down` entre « De » et « Vers », grisé si un champ est vide ou quand « De » ne propose pas le « Vers » actuel (`isAccountOffered`), absent si verrouillé, échange par la règle de `TransferFormDraft`.

### `3)` Ombre et préchargement

> Vérifier si iOS a le même manque, proposer avant de coder.

1. Constat et proposition à Maxime ; rien codé sans son accord.

### `4)` Tests et textes

> Swift Testing et `Localizable.xcstrings` en fr, en, de, it.

1. Tests sur le brouillon (échange, sens inversé) et le bloc.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Le résumé iOS montre −X et +X et les soldes alignés, ambre sous zéro. |
| 2 | L'inversion se comporte comme sur le web. |
| 3 | Constat écrit, décision de Maxime reçue. |
| 4 | `PulpeTests` vert. |
