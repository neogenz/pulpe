---
status: pending
---

# Instruction: Socle visuel et widget « 12 prochains mois »

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── ios/
    ├── DESIGN.md ✏️
    ├── project.yml ✏️
    ├── Pulpe/
    │   └── Resources/
    │       └── Localizable.xcstrings ✏️
    └── PulpeWidget/
        ├── Info.plist ✏️
        └── Widgets/
            ├── WidgetAddLink.swift ✏️
            └── YearOverview/
                ├── YearOverviewEntry.swift ✏️
                ├── YearOverviewWidget.swift ✏️
                └── YearOverviewWidgetView.swift ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Simulateur iPhone 17, compte démo, budgets jusqu'à juillet 2027, app synchronisée | Cache rempli | system |
| Happy path   | Poser « 12 prochains mois » en petit, moyen et grand | Petit : disponible du mois en Manrope et 3 mois suivants ; moyen : 6 mois en deux colonnes et « + » ; grand : 12 mois en deux colonnes de 6 et « + Noter une dépense » | system |
| Edge case    | Mois sans budget (août à novembre 2027) | « à créer » en encre secondaire, point en pointillé, pas de montant | system |
| Edge case    | Mois au disponible négatif (juin 2027 à −140) | Montant en ocre, jamais en rouge | system |
| Edge case    | Montant rond puis montant à centimes | `809` sans `.00`, `3’675.02` avec ses centimes | system |
| Edge case    | Passage de décembre 2026 à janvier 2027 dans la liste | L'année 2027 est lisible au premier mois qui la traverse | system |
| Edge case    | Mode sombre | Fond Pulpe sombre, pas de noir pur ; textes lisibles | system |
| Edge case    | Aucun cache (déconnecté) | État vide existant avec l'icône Pulpe, sans montant | system |
| Happy path   | Tap sur un mois avec budget, puis sur « + » | Le mois s'ouvre dans l'app ; la feuille « Nouvelle dépense » s'ouvre | system |

## Wireframe

```txt
Grand (12 mois)                          Moyen (6 mois)
┌─────────────────────────────────────┐  ┌─────────────────────────────────────┐
│ (1) 12 prochains mois    dispo · CHF│  │ (1) 12 prochains mois          (5) +│
├──────────────────┬──────────────────┤  ├──────────────────┬──────────────────┤
│ (2) ● Déc. 3’675.02│ ○ Juin      −140│  │ (2) ● Déc. 3’675.02│ ○ Mars       809│
│     ○ Janv. 2027   │ ○ Juil. 2’645.02│  │     ○ Janv. 2027   │ ○ Avr.  1’215.50│
│          2’420.10  │ ┊ Août   à créer│  │          2’420.10  │ ○ Mai        809│
│     ○ Févr.     809│ ┊ Sept.  à créer│  │     ○ Févr.     809│                 │
│     ○ Mars      809│ ┊ Oct.   à créer│  └──────────────────┴──────────────────┘
│     ○ Avr. 1’215.50│ ┊ Nov.   à créer│
│     ○ Mai       809│                 │  Petit
├──────────────────┴──────────────────┤  ┌──────────────────┐
│ (3) (+) Noter une dépense           │  │ (4) Disponible déc.│
└─────────────────────────────────────┘  │     3’675.02       │
                                         │ (2) Janv. 2’420.10 │
                                         │     Févr.      809 │
                                         │     Mars       809 │
                                         └──────────────────┘
```

1. En-tête : titre du widget, unité à droite (grand) ou bouton « + » (moyen).
2. Lignes de mois : point d'état (plein vert = mois en cours, anneau = budget, pointillé = à créer), mois court, montant Manrope aligné à droite ; l'année apparaît au premier mois de l'année suivante.
3. Ligne d'ajout : disque `accentWash` avec « + » et « Noter une dépense », lien `pulpe://add-expense`, cible de 44 pt.
4. Disponible du mois en cours en grand Manrope, avec le nom du mois.
5. Bouton « + » rond de 44 pt, même lien que la ligne d'ajout.

## Tasks to do

### `1)` Manrope et fond Pulpe dans l'extension

> Les montants du widget ont la même voix que l'app.

1. Dans `project.yml`, ajouter `Pulpe/Resources/Fonts/Manrope-VariableFont_wght.ttf` aux sources de la cible widget et `UIAppFonts` à son `info`, puis `xcodegen generate --use-cache` (régénère `PulpeWidget/Info.plist`).
2. Dans `WidgetAddLink.swift`, regrouper les pièces partagées des deux widgets : fond de conteneur `Color.surface` (clair et sombre), ligne d'ajout « + Noter une dépense », bouton « + » rond, montant Manrope via `PulpeTypography` et `asAmount(for:)`.

### `2)` Widget « 12 prochains mois »

> Voir d'un coup d'œil le disponible des 12 prochains mois et noter une dépense.

1. `YearOverviewWidget` : nom affiché « 12 prochains mois », description, familles petit, moyen et grand.
2. `YearOverviewWidgetView` : une vue par taille selon le Wireframe, marges de contenu système sans marge ajoutée, tous les espacements depuis `DesignTokens` ; les montants restent `.privacySensitive()` comme aujourd'hui (StandBy, iPhone verrouillé).
3. `YearOverviewEntry` : aperçus en 12 mois glissants.
4. Ajouter les nouveaux textes au catalogue `Localizable.xcstrings` (fr, en, de, it).

### `3)` Documentation du design

> La grammaire des widgets est écrite là où l'app lit la sienne.

1. Ajouter à `ios/DESIGN.md` une section « Widgets » : liste à cocher, fond `surface`, Manrope pour les montants, tailles et contenu de chaque widget.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | Dans une capture du simulateur, les montants du widget sont en Manrope épais (comparés à « 3’675.02 » de l'app) et le fond sombre n'est pas noir pur. |
| 2 | Les trois tailles s'affichent comme le Wireframe en clair et en sombre ; un mois sans budget dit « à créer » ; juin 2027 est en ocre ; « + » ouvre la feuille d'ajout. |
| 3 | `ios/DESIGN.md` décrit les deux widgets et leurs tailles. |
