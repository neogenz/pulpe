---
status: pending
---

# Instruction: Coche à la main et jauge deux tons

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── ios/
    ├── DESIGN.md  ✏️
    ├── Pulpe/
    │   ├── Features/
    │   │   └── CurrentMonth/
    │   │       └── Reconciliation/
    │   │           └── ReconcileGuideView.swift  ✏️
    │   └── Shared/
    │       ├── Components/
    │       │   ├── HandTick.swift  ✅
    │       │   ├── PointCircle.swift  ✏️
    │       │   ├── AvailableSplit.swift  ✏️
    │       │   └── SegmentedBar.swift  ✏️
    │       ├── Design/
    │       │   ├── DesignTokens.swift  ✏️
    │       │   └── DesignTokens+HandMarks.swift  ✅
    │       └── Extensions/
    │           └── Color+Pulpe.swift  ✏️
    └── PulpeTests/
        └── Shared/
            ├── Components/
            │   └── AvailableSplitTests.swift  ✅
            └── Design/
                └── HeroContrastTests.swift  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Ouvrir un mois qui a des lignes pointées et des lignes à pointer | Liste du mois affichée | system |
| Happy path   | Toucher le rond d'une ligne à pointer | L'anneau s'efface, la coche se trace seule à sa place, retour haptique, VoiceOver dit « Pointé » | system |
| Happy path   | Regarder le haut d'un mois puis le haut d'un modèle | Jauge : part engagée en encre, reste en vert, joint droit, légende sur une ligne « 79 % engagé · Dépenses 4’094.80 · Épargne 1’088 » | system |
| Edge case    | Activer « Réduire les animations » et pointer | La coche apparaît en fondu, rien ne se trace | system |
| Edge case    | Filtre « À pointer » actif, pointer une ligne | La coche reste visible un instant avant que la ligne quitte la liste | system |
| Edge case    | Toucher une ligne déjà pointée | L'anneau revient | system |
| Edge case    | Ouvrir le guide « Comparer avec mes comptes » | La ligne d'exemple se coche avec la même coche à la main | system |
| Edge case    | Regarder la barre d'un mois « En cours » sur Budgets | Barre inchangée : segments arrondis comme avant | system |
| Edge case    | Dépenses et épargne au-dessus des revenus, dans `AvailableSplitTests` | Piste ocre, part en encre égale à la part couverte par les revenus | cli |
| Edge case    | Des prévisions dépassées dans un mois encore positif, dans `AvailableSplitTests` | La fin de la part en encre passe en ocre, de la largeur du dépassement | cli |
| Edge case    | Épargne à zéro, dans `AvailableSplitTests` | La légende ne cite pas l'épargne | cli |
| Edge case    | Lancer `BudgetDetailsPointingUITests` sans le modifier | Le test passe : libellés « À pointer » et « Pointé » inchangés | cli |
| Teardown     | Remettre les lignes de test dans leur état de départ | Mois comme avant | system |

## Tasks to do

### `1)` Tracer la coche

> Une ligne pointée porte une coche à la main, seule, à la place du rond.

1. Créer `HandTick`, une `Shape` d'un seul tracé, à partir du chemin validé dans une boîte de 24 : `M5.6 12.7 C7 14 8.6 16 9.9 18.4 C12.2 13.4 15.3 9.2 19.4 5.6`, mis à l'échelle du rectangle reçu.
2. Ajouter `Color.handMark` (`#0E3A1C`, sombre `#CFE8D6`) et, dans `DesignTokens+HandMarks.swift`, l'épaisseur du trait (2 points, bouts ronds).
3. Dans `PointCircle`, remplacer le disque vert et le pictogramme `checkmark` par `HandTick` ; l'anneau reste pour l'état non pointé.
4. Animer avec `trim` sur la durée actuelle ; avec « Réduire les animations », un simple fondu.
5. Garder la zone de 44 points, les libellés d'accessibilité, les retours haptiques et le délai `completionHold`.
6. Dans `ReconcileGuideView`, remplacer le disque coché redessiné par `HandTick`.
7. Retirer de `DesignTokens.Checkbox` les jetons du disque seulement s'ils n'ont plus aucun appel, widget compris (`glyphSize` sert encore à six autres fichiers).
8. Ajouter à `HeroContrastTests` la paire `handMark` sur `appBackground`, plancher 3, dans les deux thèmes.

### `2)` Jauge deux tons

> La jauge du mois montre l'engagé en encre et le reste en vert, avec sa légende sur une ligne.

1. Ajouter `Color.gaugeRemaining` (`#AAEC96`, sombre `#3E8E52`).
2. Donner à `SegmentedBar` un style de joint droit, séparé par un filet de la couleur du fond ; le style arrondi reste celui par défaut, pour la liste des budgets.
3. Dans `AvailableSplit`, sortir le calcul des segments dans une fonction statique pure qui rend les segments et la couleur de piste.
4. Cas normal : un segment encre de la part engagée (dépenses plus épargne sur le total), piste `gaugeRemaining`.
5. Cas « prévisions dépassées » : un paramètre `overrun`, nul par défaut, colore en ocre la fin du segment encre.
6. Cas « mois à court » (disponible négatif) : piste ocre, segment encre égal à la part des revenus dans le total engagé.
7. Remplacer la légende en trois colonnes par une ligne : pourcentage engagé, puis les dépenses et l'épargne avec leurs montants ; le libellé des dépenses devient un paramètre (« Dépenses » par défaut), une part nulle n'est pas citée ; l'empiler aux tailles d'accessibilité comme aujourd'hui.
8. Hauteur de 10 points (`ProgressBar.heroHeight`).
9. Écrire `AvailableSplitTests` sur les quatre cas, avec les chiffres des planches (79 %, 81 %, 101 %), et voir un test échouer une fois.

### `3)` Règle écrite

> `ios/DESIGN.md` décrit la coche et la jauge livrées.

1. Réécrire la phrase de la règle One Ledger sur l'état pointé (coche à la main seule, plus de disque vert).
2. Décrire la jauge deux tons à la place de la barre en trois parts.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Sur le mois, « À pointer », les mouvements, l'historique d'un objectif et le guide du rapprochement, une ligne pointée montre la coche seule ; `BudgetDetailsPointingUITests` passe sans modification ; `swiftlint lint --strict` ne signale pas `DesignTokens.swift` |
| 2    | Le haut d'un mois et celui d'un modèle montrent la jauge deux tons à joint droit et la légende d'une ligne ; la barre de la liste des budgets n'a pas changé ; `AvailableSplitTests` passe sur les quatre cas |
| 3    | `ios/DESIGN.md` ne décrit plus de disque vert coché ni de barre en trois parts |
