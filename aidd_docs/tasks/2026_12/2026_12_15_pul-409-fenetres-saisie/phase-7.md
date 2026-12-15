---
status: pending
---

# Instruction: Android, résumé et virement

## Architecture projection

```txt
.
└── android/
    └── src/
        ├── core/
        │   └── i18n/
        │       └── catalogs/
        ├── features/
        │   ├── budget-details/
        │   │   └── components/
        │   │       └── impact-confirm-sheet.tsx ✏️
        │   └── net-worth/
        │       └── components/
        │           ├── transfer-sheet.spec.tsx ✏️
        │           └── transfer-sheet.tsx ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Appareil ou émulateur, compte seed, « Noter un virement » | Feuille ouverte | system |
| Happy path | Lire le résumé d'un virement de 43 | Lignes par compte en colonnes avec −43 et +43 | system |
| Happy path | Bouton d'inversion | « De » et « Vers » échangés | system |
| Edge case | Inversion budget → compte séparé | Choix « Compté comme » retiré | system |
| Happy path | Basculer Épargne ou Dépense | Ligne « Compté dans … » qui change | system |

## Tasks to do

### `1)` Résumé

> Même rendu que le web dans `ImpactBlock`.

1. Variation signée par compte, colonnes alignées, solde négatif en ambre, ligne « Compté dans … ».

### `2)` Virement

> Même bouton et même piège que le web.

1. Bouton d'inversion dans `transfer-sheet.tsx`, avec la règle `keptTransferTo` importée de `pulpe-shared`.

### `3)` Ombre et préchargement

> Vérifier si Android a le même manque, proposer avant de coder.

1. Constat et proposition à Maxime ; rien codé sans son accord.

### `4)` Tests et textes

> Catalogues fr, en, de, it ; specs Jest.

1. `transfer-sheet.spec.tsx` et la spec du bloc.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Le résumé Android montre −X et +X et les soldes alignés, ambre sous zéro. |
| 2 | L'inversion se comporte comme sur le web. |
| 3 | Constat écrit, décision de Maxime reçue. |
| 4 | `pnpm --filter android quality` vert. |
