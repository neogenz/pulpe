---
status: pending
---

# Instruction: Widget « Ajout et pointage »

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── ios/
    ├── Pulpe/
    │   └── Resources/
    │       └── Localizable.xcstrings ✏️
    └── PulpeWidget/
        └── Widgets/
            └── CurrentMonth/
                ├── CurrentMonthEntry.swift ✏️
                ├── CurrentMonthWidget.swift ✏️
                ├── CurrentMonthWidgetView.swift ✏️
                └── WidgetToPointRow.swift ✅
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Simulateur, compte démo, décembre 2026 avec 22 lignes à pointer | Cache rempli | system |
| Happy path   | Poser « Ajout et pointage » en petit, moyen et grand | Petit : « À pointer · 22 », 1 ligne, « + Noter » ; moyen : compteur et disponible, 2 lignes, « + Noter une dépense » ; grand : 5 lignes | system |
| Happy path   | Tap sur le cercle d'une ligne | Le cercle passe en disque vert coché, la ligne dit « Pointé », le compteur baisse de 1 | system |
| Edge case    | Retaper le cercle coché | Ligne décochée, compteur revenu | system |
| Edge case    | Plus rien à pointer | « Tout est pointé » et la ligne d'ajout, sans liste vide | system |
| Edge case    | Nom long (« Épargne Vacances Japon ») | Tronqué sur une ligne, montant toujours entier | system |
| Edge case    | Familles de l'écran verrouillé (rectangulaire, circulaire, en ligne) | Inchangées : disponible du mois, masqué si l'iPhone est verrouillé | system |
| Edge case    | Mode sombre | Disque vert sombre `#7EDB83`, anneau `pointRing` sombre, fond Pulpe sombre | system |
| Happy path   | Tap sur « + Noter une dépense » | La feuille « Nouvelle dépense » s'ouvre (après le code PIN si l'app est verrouillée) | system |

## Wireframe

```txt
Moyen                                    Petit
┌─────────────────────────────────────┐  ┌──────────────────┐
│ (1) À pointer · 22    3’675.02 dispo│  │ (1) À pointer · 22 │
├─────────────────────────────────────┤  ├──────────────────┤
│ (2) ( ) Loyer               1’200   │  │ (2) ( ) Loyer      │
│         vers le 25                  │  │         1’200      │
│     (✓) Assurance habitation  38.50 │  ├──────────────────┤
│         Pointé                      │  │ (3) (+) Noter      │
├─────────────────────────────────────┤  └──────────────────┘
│ (3) (+) Noter une dépense           │
└─────────────────────────────────────┘

Grand
┌─────────────────────────────────────┐
│ (1) À pointer · 22    3’675.02 dispo│
├─────────────────────────────────────┤
│ (2) ( ) Courses               420   │
│     ( ) Loyer               1’200   │
│     ( ) Électricité            95   │
│     ( ) Internet               49.90│
│     ( ) Mobile                 29   │
├─────────────────────────────────────┤
│ (3) (+) Noter une dépense           │
└─────────────────────────────────────┘
```

1. En-tête : « À pointer · N » à gauche ; disponible du mois en Manrope à droite (moyen et grand).
2. Lignes à pointer : cercle de 28 pt dans une cible de 44 pt (`Button(intent: PointItemIntent)`), nom 16 pt semi-gras, fait 13 pt en encre secondaire (« vers le 25 » quand le jour est appris, « Pointé » une fois cochée), montant Manrope aligné à droite.
3. Ligne d'ajout partagée avec « 12 prochains mois », lien `pulpe://add-expense`.

## Tasks to do

### `1)` Ligne à pointer

> Un cercle qui pointe en un tap, dans la grammaire des lignes de l'app.

1. Créer `WidgetToPointRow` : même dessin que `PointCircle` (anneau `pointRing` de `DesignTokens.Checkbox.ringWidth`, disque `pulpePrimary` coché) mais en `Button(intent:)`, libellé d'accessibilité « Pointer <nom> » / « Dépointer <nom> ».

### `2)` Widget « Ajout et pointage »

> Ajouter une dépense et pointer depuis l'écran d'accueil.

1. `CurrentMonthWidget` : nom affiché « Ajout et pointage », description ; ajouter la famille grand aux petit, moyen et écran verrouillé existants.
2. `CurrentMonthWidgetView` : petit, moyen et grand selon le Wireframe, état « Tout est pointé », marges de contenu système sans la marge ajoutée d'aujourd'hui (`.padding(DesignTokens.Spacing.lg)` du moyen) ; montants et noms des lignes `.privacySensitive()` ; les vues de l'écran verrouillé restent telles quelles.
3. `CurrentMonthEntry` : aperçu avec les lignes de la maquette (Loyer, Assurance habitation pointée).
4. Ajouter les nouveaux textes au catalogue `Localizable.xcstrings` (fr, en, de, it).

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | VoiceOver lit « Pointer Loyer » ; le cercle fait 28 pt dans une zone de tap de 44 pt. |
| 2 | Les trois tailles s'affichent comme le Wireframe en clair et en sombre, sans bande vide due à une marge doublée ; un tap pointe la ligne et le compteur baisse ; « Tout est pointé » quand la liste est vide ; montants et noms masqués quand l'iPhone est verrouillé ; les familles de l'écran verrouillé ne changent pas. |
