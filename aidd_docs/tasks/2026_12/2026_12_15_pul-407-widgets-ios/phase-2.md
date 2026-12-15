---
status: pending
---

# Instruction: Données des widgets, 12 mois glissants et lignes à pointer

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── ios/
    ├── Pulpe/
    │   └── Domain/
    │       ├── Services/
    │       │   └── WidgetDataSyncService.swift ✏️
    │       └── Store/
    │           ├── CurrentMonthStore.swift ✏️
    │           └── MonthMovements.swift ✏️
    ├── PulpeTests/
    │   ├── Domain/
    │   │   └── Services/
    │   │       └── WidgetDataSyncServiceTests.swift ✏️
    │   └── Features/
    │       └── Widget/
    │           └── WidgetDataCoordinatorTests.swift ✏️
    └── PulpeWidget/
        ├── Models/
        │   └── BudgetWidgetData.swift ✏️
        └── Widgets/
            ├── CurrentMonth/
            │   ├── CurrentMonthEntry.swift ✏️
            │   └── CurrentMonthProvider.swift ✏️
            └── YearOverview/
                ├── YearOverviewEntry.swift ✏️
                └── YearOverviewProvider.swift ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Budgets de test (`TestDataFactory`) de décembre 2026 à juillet 2027, jour de paie `nil` puis 25 | Données prêtes | system |
| Happy path   | Construire les mois à venir au 15 décembre 2026 | 12 mois : décembre 2026 puis janvier à novembre 2027, décembre marqué mois en cours, disponibles repris de `remaining` | system |
| Edge case    | Mois sans budget (août à novembre 2027) | Identifiant `no-budget-<mois>-<année>`, disponible `nil` | system |
| Edge case    | Jour de paie 25, date du 27 décembre 2026 | La liste commence à la période de janvier 2027 (`BudgetPeriodCalculator`) | system |
| Happy path   | Construire les lignes à pointer d'un mois avec 2 mouvements et 3 prévisions non pointés | Même ordre que `CurrentMonthStore.uncheckedItems` (mouvements libres, mouvements rattachés, prévisions par jour appris), 5 au plus, compteur égal au total | system |
| Edge case    | Prévision de report (`isRollover`) ou ligne d'un compte séparé | Report exclu de la liste ; ligne séparée comptée dans le total mais absente de la liste | system |
| Edge case    | Retrait d'épargne prévu (`isPlannedSavingsWithdrawal`), que le serveur refuse de pointer | Absent de la liste, compté dans le total | system |
| Edge case    | Décoder un cache écrit par la version précédente (clé `yearBudgets`, sans `upcomingMonths`, `toPoint`, `toPointCount` ni `currency`) | Décodage réussi, mois à venir vides, aucune ligne à pointer, devise CHF, pas d'erreur | system |
| Edge case    | Cache synchronisé le mois précédent, lu après le changement de période | Le fournisseur retire les mois passés au lieu de garder un mois en cours périmé | system |

## Tasks to do

### `1)` Modèle du cache

> Le cache porte les 12 prochains mois et les lignes à pointer.

1. Dans `BudgetWidgetData.swift`, renommer `yearBudgets` en `upcomingMonths` (décodage `decodeIfPresent`, valeur `[]` par défaut ; l'ancienne clé n'est pas relue : elle portait l'année civile, et la synchronisation suivante réécrit le cache).
2. Ajouter `WidgetToPointItem` (`id`, origine prévision ou mouvement, `name`, `amount`, `kind`, jour attendu facultatif en jour du mois civil, `isChecked`) et, sur `WidgetDataCache`, `toPoint` et `toPointCount` en `decodeIfPresent`.

### `2)` Synchronisation

> L'app écrit les mêmes chiffres que ses propres écrans.

1. Dans `WidgetDataSyncService`, remplacer `buildYearBudgets` par une fonction statique testable qui part de la période en cours et avance de 12 mois en traversant l'année.
2. Construire les lignes à pointer avec `CurrentMonthStore.uncheckedItems(budgetLines:transactions:checkingDays:today:)` sur le côté budget de `MonthMovements` des détails du mois, retirer les retraits d'épargne prévus (`isPlannedSavingsWithdrawal`, comme `ReconcileAccountsFlow+Comparison.swift`) et garder les 5 premières.
3. Extraire la règle de `CurrentMonthStore.uncheckedCount` (côté budget plus comptes séparés) dans une propriété calculée `MonthMovements.uncheckedCount`, lue par la propriété existante du store et par la synchronisation, pour une seule règle de compte.
4. Extraire de `CurrentMonthStore.periodDayProgress` une variante statique (mois, année, jour de paie, date) réutilisée par la synchronisation pour le jour de période et la conversion du jour appris en jour du mois civil.

### `3)` Fournisseurs du widget

> Les deux widgets lisent le nouveau cache sans changer encore leur dessin.

1. `YearOverviewProvider` lit `upcomingMonths`, retire les mois antérieurs à la période du jour et porte l'année de chaque mois dans `MonthData`.
2. `CurrentMonthEntry` porte `toPoint` et `toPointCount` ; `CurrentMonthProvider` les remplit depuis le cache ; les aperçus (`preview`) reprennent les données de la maquette.

### `4)` Tests

> Verrouiller le calcul des mois et l'ordre des lignes.

1. Ajouter à `WidgetDataSyncServiceTests` les cas « system » du Test Scope sur les fonctions statiques.
2. Ajouter à `WidgetDataCacheTests` le décodage d'un ancien cache et l'aller-retour du nouveau.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | Un JSON de cache de la version précédente se décode ; le nouveau cache fait l'aller-retour JSON sans perte. |
| 2 | Au 15 décembre 2026, le cache liste décembre 2026 puis janvier à novembre 2027 ; les lignes à pointer suivent l'ordre de l'app et le compteur égale celui de la page « À pointer ». |
| 3 | L'app et l'extension compilent ; les widgets existants s'affichent encore avec les nouvelles données. |
| 4 | Les nouveaux tests échouent quand on remet l'année civile ou qu'on inverse l'ordre, puis passent ; nombre de tests exécutés supérieur à zéro. |
