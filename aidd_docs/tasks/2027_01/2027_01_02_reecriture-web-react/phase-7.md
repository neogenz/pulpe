---
status: pending
---

# Instruction: Budgets et modèles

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
        │   ├── budgets/  ✅
        │   └── templates/  ✅
        ├── pulpe/  ✏️
        └── routes/  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Deux années de budgets, trois modèles | Mêmes tuiles et mêmes restes dans les deux apps | browser |
| Happy path   | Créer un mois depuis un modèle, puis l'ouvrir | Le mois porte les prévisions du modèle | browser |
| Happy path   | Planifier plusieurs mois d'un coup | Chaque mois choisi est créé, les existants restent intacts | browser |
| Happy path   | Exporter en Excel et en JSON | Les deux fichiers s'ouvrent avec les montants affichés | browser |
| Edge case    | Chercher un mouvement dans tous les budgets | Résultat ouvert au bon mois ; message si rien n'est trouvé | browser |
| Edge case    | Modifier un modèle déjà utilisé | Choix entre le modèle seul et les mois suivants (`docs/SCENARIOS.md` 4.4) | browser |
| Edge case    | Une prévision de modèle est refusée, puis le modèle est rouvert | L'état d'avant, jamais la ligne refusée (PUL-172) | browser |
| Edge case    | Supprimer un modèle utilisé | Refus, avec les budgets liés nommés (`docs/SCENARIOS.md` 4.5) | browser |
| Edge case    | Année sans budget | L'état vide de la planche | browser |
| Teardown     | Supprimer les mois et modèles créés | Liste de départ | browser |

## Wireframe

```txt
┌────────────────────────────────────────────────────────┐
│ (1) Titre   exporter   chercher   planifier   créer    │
├────────────────────────────────────────────────────────┤
│ (2) 2026    2027    2028                               │
├──────────────────┬──────────────────┬──────────────────┤
│ (3) Janvier      │ Février          │ Mars             │
│  reste           │  reste           │  créer           │
├──────────────────┼──────────────────┼──────────────────┤
│ Avril            │ Mai              │ Juin             │
│  créer           │  créer           │  créer           │
└──────────────────┴──────────────────┴──────────────────┘
```

1. Actions de la page ; les moins fréquentes passent dans un menu sur téléphone.
2. Une année à la fois.
3. Une tuile par mois : son reste, ou la création. La planche de la phase 1 gagne.

## Tasks to do

### `1)` Liste des budgets

> Une année se lit d'un coup d'œil.

1. Partir de `android/src/features/budgets/`.
2. Recherche globale, création, planification de plusieurs mois.
3. Export JSON et Excel : charger la bibliothèque Excel au clic, pas avec la page.

### `2)` Modèles

> Liste, création, détail, suppression.

1. Partir de `android/src/features/templates/`.
2. Un refus ramène aussi les données gardées en mémoire à l'état d'avant, tout de suite (PUL-172).
3. N'envoyer les tags d'une ligne que s'ils ont changé (PUL-428).

### `3)` Lancer les tests communs sur React

1. Ajouter à `react-ready.ts` : `budget-search`, `budget-creation`, `budget-export`, `budget-template-deletion`, `budget-template-management`, `template-details-view`, `template-propagation`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Les douze tuiles d'une année montrent les mêmes restes dans les deux apps, et l'export des deux apps donne les mêmes lignes |
| 2    | Après un refus, quitter puis rouvrir le modèle hors connexion montre l'état d'avant |
| 3    | Les sept fichiers passent sur `react` et sur `angular` |
