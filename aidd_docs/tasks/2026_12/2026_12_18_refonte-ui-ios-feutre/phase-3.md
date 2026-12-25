---
status: done
---

# Instruction: Budget du mois : haut annoté et deux états de dépassement

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── ios/
    ├── DESIGN.md  ✏️
    ├── Pulpe/
    │   ├── Resources/
    │   │   └── Localizable.xcstrings  ✏️
    │   ├── Features/
    │   │   └── Budgets/
    │   │       └── BudgetDetails/
    │   │           ├── BudgetDetailsView.swift  ✏️
    │   │           ├── BudgetDetailsView+MonthMenu.swift  ✏️
    │   │           ├── BudgetDetailHero.swift  ✏️
    │   │           ├── BudgetMixedSection.swift  ✏️
    │   │           ├── BudgetTypeFilter.swift  ✏️
    │   │           ├── Projection/
    │   │           │   ├── BudgetDetailsScreenState.swift  ✏️
    │   │           │   ├── BudgetDetailsProjector.swift  ✏️
    │   │           │   └── BudgetDetailsProjector+Overrun.swift  ✅
    │   │           └── SavingsWithdrawal/
    │   │               ├── BudgetDetailsView+SavingsWithdrawalCard.swift  ✏️
    │   │               └── SavingsWithdrawalGate.swift  ✅
    │   └── Shared/
    │       ├── Components/
    │       │   ├── TextHighlight.swift  ✅
    │       │   ├── HeroAmount.swift  ✅
    │       │   ├── HandNote.swift  ✅
    │       │   ├── NavTitle.swift  ✅
    │       │   └── PulpeChip.swift  ✏️
    │       └── Extensions/
    │           └── Color+Pulpe.swift  ✏️
    └── PulpeTests/
        ├── Features/
        │   └── Budgets/
        │       └── BudgetDetails/
        │           ├── SavingsWithdrawalGateTests.swift  ✏️
        │           └── Projection/
        │               └── BudgetDetailsScreenStateProjectionTests.swift  ✏️
        └── Shared/
            └── Design/
                └── HeroContrastTests.swift  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test avec le mois en cours, un mois à venir et un mois passé | Les trois mois s'ouvrent depuis Budgets | system |
| Happy path   | Ouvrir le mois en cours, dans le plan | Mois et période « 25 oct. au 24 nov. » dans la barre du haut, chiffre surligné, note « pour 21 jours », « Disponible à dépenser », jauge deux tons, puis les filtres et les sections | system |
| Happy path   | Filtre « À pointer » (celui d'ouverture), toucher « Report d'octobre » dans Revenus | La ligne est visible sous ce filtre et ouvre le budget d'octobre | system |
| Edge case    | Dépasser deux prévisions sans rendre le mois négatif | Le haut ne change pas (chiffre positif, surligné) ; la jauge porte un bout ocre ; « Dépassées 2 » a son compte en ocre ; les deux lignes disent « 64.20 au-delà du prévu » | system |
| Edge case    | Aucune prévision dépassée | Le filtre « Dépassées » n'affiche pas de « 0 » | system |
| Edge case    | Rendre le mois négatif (une dépense de 1’440 au lieu de 120) | Chiffre « −71.50 » en ocre, sans surlignage ni note, « À combler », piste de jauge ocre, bouton « Couvrir avec mon épargne » qui ouvre la feuille | system |
| Edge case    | Ouvrir un mois passé resté négatif | Chiffre en ocre, pas de bouton | system |
| Edge case    | Ouvrir un mois à venir | Note « dans 22 jours », « Disponible prévu » | system |
| Edge case    | Masquer les montants depuis l'Accueil, revenir sur le mois | Le chiffre est flouté, le surlignage ne laisse rien deviner | system |
| Edge case    | Taille de texte d'accessibilité la plus grande | Le chiffre tient sur une ligne, la note ne le recouvre pas | system |
| Edge case    | Lancer `BudgetDetailsArchitectureTests` et `SpreadExistingPresentationTests` | Les deux passent : aucun fichier au-dessus de 350 lignes, sous-titre de période partagé inchangé | cli |
| Teardown     | Supprimer les mouvements de test | Mois comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ (1) ‹        Novembre              ⋯ │   │ (1) ‹        Novembre              ⋯ │
│          25 oct. au 24 nov.           │   │          25 oct. au 24 nov.           │
├──────────────────────────────────────┤   ├──────────────────────────────────────┤
│ (2)                  pour 21 jours ↙  │   │ (7)  −71.50 CHF   (ocre, nu)          │
│      ▓1’357▓.20 CHF                   │   │      À combler            Le calcul › │
│ (3)  Disponible à dépenser  Le calcul›│   │      ████████████████████▒ (piste ocre)│
│ (4)  ███████████████░░░░░ 79 % engagé │   │      101 % engagé · Dépenses 5’523.50 │
│      Dépenses 4’094.80 · Épargne 1’088│   │ (8)  [ Couvrir avec mon épargne ]     │
├──────────────────────────────────────┤   ├──────────────────────────────────────┤
│ (5)  À pointer 7 │ Tout │ Dépassées   │   │ (5)  À pointer 8 │ Tout │ Dépassées 3 │
├──────────────────────────────────────┤   ├──────────────────────────────────────┤
│ (6)  Revenus                   6’540  │   │ (6)  sections et lignes               │
│      ✓ Salaire               +6’200   │   │      ○ Assurance voiture      1’440   │
│      ↩ Report d'octobre        +340   │   │        1’320 au-delà du prévu         │
│      ○ Courses  ▬▬▬▬▭  Reste 215.70   │   │                                       │
└──────────────────────────────────────┘   └──────────────────────────────────────┘
        mois dans le plan                          mois à combler
```

1. Barre du haut : retour, le mois en Poppins et sa période dessous, le menu du mois. Le grand titre dans le contenu disparaît.
2. Le chiffre : seul, grand, la partie entière surlignée ; la note à la main dit le temps qu'il reste, sur le mois en cours ou à venir seulement.
3. Légende du chiffre et lien vers le calcul.
4. Jauge deux tons et sa légende d'une ligne.
5. Filtres, « À pointer » en premier ; le compte de « Dépassées » est en ocre dès qu'il y en a, absent à zéro.
6. Sections et lignes : coche à la main si pointé, rond si à pointer, pastille grise pour le report calculé par l'app, qui ouvre le mois précédent.
7. Mois à combler : le chiffre négatif en ocre avec son signe, sans surlignage ni note.
8. Le bouton qui propose de couvrir avec l'épargne, à la place de la carte « Un mois un peu juste ? ».

## Tasks to do

### `1)` Surlignage, grand chiffre, note à la main, titre de barre

> Quatre composants partagés, créés là où ils servent pour la première fois.

1. Ajouter `Color.highlight` (`#C2F3B5`, sombre `#2E6B3C`) et sa paire de contraste avec l'encre dans `HeroContrastTests`, plancher 4.5, deux thèmes.
2. Créer `TextHighlight` : une bande derrière un texte d'une ligne, à 92 % de sa hauteur, coins inégaux, cachée de VoiceOver ; ses mesures vont dans `DesignTokens+HandMarks.swift`.
3. Créer `HeroAmount` : partie entière en grand, centimes plus petits, devise en suffixe ; options surligné, centré, taille ; en ocre avec son signe moins quand le montant est négatif ; garde `sensitiveAmount()` et `contentTransition(.numericText())`.
4. Créer `HandNote` : rôle typographique de la note (phase 1), penchée de 3 degrés, avec une flèche tracée en option.
5. Créer `NavTitle` : un titre en Poppins et une légende dessous, à poser au centre de la barre avec `ToolbarItem(placement: .principal)`.

### `2)` Haut du mois

> Le haut validé, à plat sur le papier.

1. Dans `BudgetDetailsView+MonthMenu`, ajouter une fonction qui rend la période seule (« 25 oct. au 24 nov. »), sans toucher `periodSubtitle`, partagée avec la liste des budgets, la création d'un mois et un test.
2. Dans `BudgetDetailsView`, poser `NavTitle` (mois, période) dans la barre du haut et retirer `PageHeader` du contenu.
3. Dans `BudgetDetailHero`, retirer la carte blanche et composer : `HandNote`, `HeroAmount` surligné, légende « Disponible à dépenser » ou « Disponible prévu » avec « Le calcul », `AvailableSplit`.
4. Calculer la note dans la vue avec `BudgetPeriodCalculator` : « pour N jours » sur le mois en cours, « dans N jours » sur un mois à venir, rien sur un mois passé.
5. Retirer du haut la ligne « Report de … inclus » ; dans `BudgetDetailsView`, afficher la ligne de report de Revenus sous « À pointer » comme sous « Tout », et dans `BudgetMixedSection` lui faire porter l'ouverture du mois précédent, avec l'action d'accessibilité « Voir le budget précédent ».
6. Garder les identifiants `budgetDetailHeroAmount` et `budgetCalculationLink`.

### `3)` Filtres et prévisions dépassées dans un mois positif

> Le dépassement se lit sur les lignes, le filtre et un bout de jauge, pas en haut.

1. Ajouter le total des dépassements à `BudgetDetailsScreenState.HeroState`, calculé dans `BudgetDetailsProjector+Overrun.swift`, avec un test de projection.
2. Le passer à `AvailableSplit` (`overrun`).
3. Dans `BudgetTypeFilter`, ordonner « À pointer », « Tout », « Dépassées », sans changer les identifiants `budgetCheckedFilter-*`.
4. Donner à `PulpeChip` une teinte de compte ; l'utiliser en ocre sur « Dépassées » quand le compte dépasse zéro, et ne pas afficher ce compte à zéro.

### `4)` Mois à combler

> L'ocre monte en haut seulement quand le mois entier est à court.

1. Quand le disponible est négatif : `HeroAmount` sans surlignage, pas de note, légende « À combler ».
2. Remplacer la carte par un bouton « Couvrir avec mon épargne » sous la jauge, qui ouvre la feuille existante avec le même montant manquant.
3. Déplacer la règle d'affichage (déficit sur un mois en cours ou à venir) dans `SavingsWithdrawalGate.swift`, sans la mémoire de refus, et supprimer `TightMonthCard.swift` ainsi que la clé `dismissedSavingsWithdrawalCardBudgetIds`.
4. Mettre `SavingsWithdrawalCardGateTests` à jour : le cas « caché une fois refusé » disparaît.

### `5)` Textes et règle écrite

> Les nouveaux textes existent dans les quatre langues et le document de design suit.

1. Ajouter à `Localizable.xcstrings` « Disponible prévu », « pour %lld jours » et « dans %lld jours » (avec leurs formes de pluriel), en allemand, anglais et italien ; « À combler » et « Couvrir avec mon épargne » existent déjà.
2. Retirer les trois textes propres à la carte supprimée (« Un mois un peu juste ? », « Tu peux couvrir ce mois avec ton épargne. », « Couvrir ce mois avec mon épargne ») après avoir vérifié qu'ils n'ont pas d'autre appel ; garder « Plus tard », utilisé ailleurs.
3. Dans `ios/DESIGN.md`, réécrire la règle Hero Flat et la carte du héros du mois ; ajouter les règles du surlignage (un par écran, sur du texte) et des deux états de dépassement.

### `6)` Écarts relevés sur les planches

> Relevés en posant les captures de la phase 2 à côté des planches « Budget du mois », « prévisions dépassées », « à combler », « Mois-menu », « Mois-futur » et leurs versions sombres. La planche gagne ; les écarts laissés sont dits ici.

1. Sous-titre d'une ligne : « Chaque mois » et « Une fois » (90 et 12 occurrences sur les planches), jamais « Mensuel » ni « Ponctuel ». Le libellé vient de `TransactionRecurrence.label` ; « Une fois » entre au catalogue avec son allemand, son anglais et son italien. Dans `AGENTS.md`, la règle de vocabulaire devient `fixed` → "Chaque mois" (web : "Mensuel") | `one_off` → "Une fois" (web : "Ponctuel"), mot pour mot comme la branche Android ; `pnpm test:lexicon` passe.
2. Ligne pointée : son sous-titre seul, sans « · pointé » ; le libellé VoiceOver dit toujours « Pointé ».
3. Chevrons : aucune ligne de prévision n'en porte (planches « Budget du mois », sept sur huit) ; la ligne de report garde le sien. « Mois-futur » en dessine un sur chaque ligne : écart dit, non suivi.
4. Légende de la jauge sur une ligne à la taille de texte par défaut, carte blanche retirée.
5. Jauge des deux états de dépassement, en clair et en sombre, réglée sur les planches sombres : le bout ocre (`#E5A33A` en sombre) touche le vert de la piste à 1.85:1, mais un filet de 2 points couleur du fond les sépare, comme sur la planche, et le dépassement se lit aussi en texte (compte ocre de « Dépassées », sous-titre ocre des lignes).
6. Le surlignage couvre le nombre entier, centimes compris (`.mk` de la planche), pas la devise.
7. La puce choisie des filtres du mois n'a pas de coche (planches du mois) ; les autres puces de l'app gardent la leur (planche « Mouvements »).
8. Total d'une section en Poppins gras 16 en encre secondaire, comme les montants des lignes ; le changement vit dans `SectionHeader` et vaut pour tous ses écrans.
9. Jauge d'une ligne : remplissage en encre secondaire (`.meter > i`), ocre une fois dépassée ; sous-titre de dépassement en semi-gras ocre.
10. Pied d'une section : « Ajouter », VoiceOver « Ajouter une prévision à Revenus ».
11. Un mouvement sans prévision est une ligne de la section de sa nature, sous-titre « Imprévu · date », compté dans le total de la section ; le bloc « Hors prévision » disparaît du mois.
12. Légende du chiffre « Disponible à dépenser » en 15 points, comme la planche.
13. Mois à venir : le bandeau « Ce mois n'a pas commencé… » laisse place à la phrase de pied « Tu peux déjà pointer une prévision payée d'avance. » (planche « Mois-futur »). Écart dit, non suivi : la planche range Dépenses avant Épargne, les planches du mois en cours font l'inverse.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Le chiffre du mois est surligné en clair et en sombre ; VoiceOver lit le montant une seule fois ; le test de contraste passe |
| 2    | Le mois en cours ressemble à la planche « Budget du mois » : mois et période dans la barre, chiffre seul, note, jauge, pas de carte blanche ; sous « À pointer », la ligne de report est là et ouvre le mois précédent ; `SpreadExistingPresentationTests` passe sans modification |
| 3    | Avec deux prévisions dépassées et un mois positif, l'écran ressemble à « Budget du mois · prévisions dépassées » et le chiffre reste surligné ; `BudgetDetailsArchitectureTests` passe |
| 4    | Avec un mois négatif en cours, l'écran ressemble à « Budget du mois · à combler » et le bouton ouvre « Couvrir avec mon épargne » ; sur un mois passé négatif, pas de bouton |
| 5    | En allemand, anglais et italien, aucun des nouveaux textes n'apparaît en français ; « Plus tard » s'affiche toujours sur la demande de notifications ; `ios/DESIGN.md` décrit le haut livré |
| 6    | Sur les captures du mois en cours, des deux dépassements, du menu et du mois à venir, posées à côté de leur planche, en clair et en sombre : sous-titres « Chaque mois » et « Une fois », pas de « · pointé », pas de chevron sur les prévisions, légende d'une ligne, nombre surligné centimes compris, puce sans coche, totaux en Poppins, mouvements imprévus dans leur section, « Ajouter » en pied ; `pnpm test:lexicon` passe ; VoiceOver dit « Pointé » sur une ligne pointée ; chaque écart restant est nommé dans le commit |
