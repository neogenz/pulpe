---
status: done
---

# Instruction: Accueil : chiffre centré, courbe bord à bord, deux états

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
    │   │   └── CurrentMonth/
    │   │       ├── CurrentMonthView.swift  ✏️
    │   │       ├── CurrentMonthView+Dashboard.swift  ✏️
    │   │       └── Components/
    │   │           ├── HomeHeroCard.swift  ✏️
    │   │           ├── HomeHeroCard+Chart.swift  ✏️
    │   │           ├── HomeStartCard.swift  ✏️
    │   │           ├── HomeTodoCard.swift  ✏️
    │   │           └── HomeTodoPresentation.swift  ✏️
    │   └── Shared/
    │       └── Components/
    │           ├── TextHighlight.swift  ✏️
    │           ├── TodoRow.swift  ✏️
    │           └── HeroZone/
    │               └── HeroVerdictPresentation.swift  ✏️
    ├── PulpeTests/
    │   └── Features/
    │       └── CurrentMonth/
    │           └── HomeHeroCardTests.swift  ✏️
    └── PulpeUITests/
        └── ContextualCreationUITests.swift  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test, mois en cours dans le plan, sept éléments à pointer | Accueil affiché | system |
| Happy path   | Ouvrir l'Accueil | Mois et « Jour 10 sur 31 » au centre de la barre, œil et avatar à droite, chiffre centré sans carte, « à dépenser d'ici le 24 novembre », « Tu es pile sur ton plan. » avec « pile sur ton plan » surligné, courbe d'un bord à l'autre, puis « À faire » | system |
| Happy path   | Regarder la courbe | Une aire verte sous le trait réel, un point et le mot « aujourd'hui », un pointillé jusqu'à la fin du mois, les deux dates aux extrémités, plus de trait de plan | system |
| Happy path   | Regarder « À faire » | Note « commence par là » près du titre, « 7 à pointer » sans phrase dessous, trois suggestions avec leur rond | system |
| Edge case    | Deux prévisions dépassées, mois encore positif | Chiffre et courbe inchangés, plus de phrase d'état, première ligne « 2 prévisions dépassées » avec « Courses, Sorties » et un disque ocre | system |
| Edge case    | Une dépense hors prévision, aucune prévision dépassée | La phrase existante « Depuis le …, il te reste moins que prévu. » s'affiche, sans surlignage | system |
| Edge case    | Mois négatif | « −71.50 » en ocre, « à combler d'ici le 24 novembre », bouton « Couvrir avec mon épargne » qui ouvre le mois puis la feuille, aire grise sous un trait resté en encre | system |
| Edge case    | Rien à pointer et aucun dépassement | Pas de note « commence par là » | system |
| Edge case    | Toucher l'œil dans la barre | Montants floutés partout, surlignage compris | system |
| Edge case    | Faire glisser le doigt sur la courbe | Le chiffre suit le jour touché, comme aujourd'hui | system |
| Edge case    | Premier jour d'un compte neuf | Titre « À faire » et note « commence par là » au-dessus de « Ajoute ta première dépense » et « Pointe ce qui est déjà passé » ; au-dessus, un point « aujourd'hui » et un pointillé qui descend jusqu'au 24 novembre, sans aire | system |
| Edge case    | Allemand, taille de texte agrandie | La phrase passe sur deux lignes et la bande suit le morceau surligné | system |
| Edge case    | iPhone Duo ouvert | Le mois à gauche, « À faire » à droite, comme aujourd'hui | system |
| Edge case    | Lancer `ContextualCreationUITests` | Le test passe : identifiants gardés, et il affirme désormais que la courbe existe le premier mois | cli |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1)        Novembre           (œil)(L)│
│          Jour 10 sur 31               │
├──────────────────────────────────────┤
│ (2)        1’357.20 CHF               │
│     à dépenser d'ici le 24 novembre   │
│ (3)  Tu es ▓pile sur ton plan▓.       │
│              Le calcul ›              │
│ (4) ╲___        aujourd'hui           │
│ ░░░░░░░╲_____●· · · · · · · · · · · · │
│ 25 oct.                       24 nov. │
├──────────────────────────────────────┤
│ (5) À faire        commence par là ↙  │
│ ┌──────────────────────────────────┐ │
│ │ (6) ◔ 7 à pointer               › │ │
│ │     ○ Café Lomi            6.50   │ │
│ │     ○ Migros              84.30   │ │
│ │     ○ Assurance maladie     385   │ │
│ │ (7) ◔ Octobre est terminé       › │ │
│ └──────────────────────────────────┘ │
│ (8) Mouvements récents                │
└──────────────────────────────────────┘
```

1. Barre du haut : le mois en Poppins et le jour dessous, au centre ; l'œil qui masque les montants et l'avatar à droite. Le grand titre dans le contenu disparaît.
2. Le chiffre : centré, sans carte, première chose lue.
3. La phrase d'état, seul surlignage de l'écran ; elle disparaît quand des prévisions sont dépassées ou que le mois est à combler.
4. La courbe du mois, sans marge ni carte : aire sous le trait réel, point d'aujourd'hui, pointillé de tendance, dates aux deux bouts.
5. « À faire », premier bloc sous le haut ; la note à la main ne s'affiche que s'il y a quelque chose à faire.
6. La ligne d'entrée du pointage et ses suggestions ; quand des prévisions sont dépassées, leur ligne passe devant.
7. Le bilan du mois terminé.
8. Les mouvements récents, inchangés.

## Tasks to do

### `1)` Barre et haut de l'Accueil

> Le chiffre d'abord, à plat sur le papier.

1. Dans `CurrentMonthView`, poser `NavTitle` (mois, « Jour N sur M ») au centre de la barre et ajouter le bouton œil à côté de l'avatar, avec l'identifiant `homeAmountsToggle`.
2. Dans `CurrentMonthView+Dashboard`, retirer `PageHeader` du contenu ; garder la disposition en deux volets de l'iPhone Duo.
3. Dans `HomeHeroCard`, retirer la carte blanche et l'œil, et composer, centré : `HeroAmount` en grande taille, « à dépenser d'ici le … », la phrase d'état dans son rôle typographique (phase 1), « Le calcul ».
4. Garder la lecture au doigt et les identifiants `homeProjectedBalanceAmount`, `homeHeroMetrics`, `homeHeroVerdict`.

### `2)` Surligner un morceau de phrase

> « pile sur ton plan » est surligné dans les quatre langues, même sur deux lignes.

1. Dans `Localizable.xcstrings`, baliser le morceau à surligner dans « Tu es pile sur ton plan. » et ses trois traductions, avec le gras Markdown que `AppLocale` sait déjà garder.
2. Étendre `TextHighlight` : le morceau balisé reçoit un attribut (`customAttribute`) et un `TextRenderer` dessine la bande derrière lui, ligne par ligne.
3. Dans `HeroVerdictPresentation`, rendre la phrase « dans le plan » avec sa balise ; les autres phrases ne changent pas.
4. Mettre à jour dans `HomeHeroCardTests` le test qui lit le texte de cette phrase.

### `3)` Courbe bord à bord

> La courbe montre le mois qui s'écoule, sans cadre.

1. Dans `HomeHeroCard+Chart`, sortir la courbe des marges du haut pour qu'elle touche les deux bords de l'écran.
2. Ajouter une aire sous le trait réel (`AreaMark`, couleur du surlignage), retirer le trait du plan, garder le pointillé de tendance et le point du jour.
3. Écrire « aujourd'hui » près du point avec `HandNote`, et les dates de début et de fin de période aux deux bouts.
4. Mois à combler : aire grise, trait toujours en encre.
5. Premier mois : dans `CurrentMonthView+Dashboard`, passer la trajectoire aussi quand `isFirstMonthStart` ; le graphique dessine le point du jour et le pointillé de tendance, sans aire ; inverser l'assertion de `ContextualCreationUITests` sur `home-balance-chart`.
6. Réécrire dans `HomeHeroCardTests` les trois tests du trait de plan (étendue du graphique, pente du plan, description parlée) pour l'aire et la tendance ; garder l'identifiant `home-balance-chart`.

### `4)` Deux états de dépassement

> Mêmes règles que le budget du mois.

1. Dans `HomeHeroCard`, ne pas afficher la phrase d'état quand le magasin signale des prévisions dépassées ou quand le mois est négatif.
2. Mois négatif : `HeroAmount` en ocre, « à combler d'ici le … », bouton « Couvrir avec mon épargne » qui passe par `requestSavingsWithdrawal` (ouvre la page du mois, puis la feuille).
3. Dans `HomeTodoCard`, placer la ligne des dépassements en premier ; dans `HomeTodoPresentation`, titre « N prévisions dépassées » et sous-titre les noms séparés par des virgules.

### `5)` « À faire » sans phrases

> Des libellés, pas des phrases.

1. Rendre le sous-titre de `TodoRow` optionnel et retirer « Pointe ce qui est déjà passé sur ton compte. » de la ligne « N à pointer ».
2. Afficher `HandNote` « commence par là » près du titre quand la carte a au moins une ligne d'action ; la cacher de VoiceOver.
3. Dans `HomeStartCard`, remplacer le titre « Pour bien démarrer » par « À faire » avec la même note.

### `6)` Textes et règle écrite

> Les textes changés existent dans les quatre langues et le document de design suit.

1. Ajouter à `Localizable.xcstrings`, avec l'allemand, l'anglais et l'italien : « Jour %lld sur %lld », « à dépenser d'ici le %@ », « à combler d'ici le %@ », « commence par là », « aujourd'hui », « %lld prévisions dépassées » (avec ses formes de pluriel).
2. Retirer les clés devenues sans appel après vérification.
3. Dans `ios/DESIGN.md`, réécrire la règle Home Ledger et la description de la surface du héros de l'Accueil.

### `7)` Écarts relevés sur les planches

> Relevés en lisant les planches « Accueil », « prévisions dépassées », « à combler », « premier jour », « montants masqués », « rappels », « sans budget » et leurs versions sombres contre le code. La planche gagne ; les écarts laissés sont dits ici.

1. Le chiffre de l'Accueil est plus grand que celui du mois : unités 78, centimes 40 en encre secondaire, devise 20 (`.k1 .num`). `HeroAmount` reçoit une taille « accueil » ; le mois garde la sienne.
2. Courbe : 150 points de haut, échelle qui part de zéro, trait réel épais de 4.2 à l'encre de la coche (`handMark`), point de 9, pointillé de tendance en encre tertiaire (trait de 2.4, pas de 1 sur 9), aire verte claire (`#D6F4CD`, sombre `#1F3B27`) ou grise à combler (`#E3DFD5`, sombre `#2A2826`). Les dates abrégées « 25 oct. » et « 24 nov. » sont dans la courbe, en bas aux deux bouts ; la date de début prend le vert de l'aire (`#2C5136`, sombre `#A6E6AA`), grise quand le mois est à combler. La ligne « Aujourd'hui » sous la courbe disparaît.
3. « aujourd'hui » s'écrit en Poppins 14, penché, au-dessus et à droite du point ; en dessous le premier jour, faute de place au-dessus.
4. VoiceOver lit la courbe comme la planche : « Ce qu'il te reste jour après jour : 6’540 à la paie du 25 octobre, 4’873 aujourd'hui, 1’357.20 estimés le 24 novembre. », sans « aujourd'hui » le premier jour.
5. Pendant la lecture au doigt, la légende « Réel le … · Prévu … » prend la place de « à dépenser d'ici le … » sous le chiffre.
6. Bouton œil : rond de verre avec l'œil ouvert quand les montants sont visibles ; rond `accentWash` avec l'œil barré en `accentInk` quand ils sont masqués (planche « montants masqués »).
7. Premier jour : la phrase est « Tu es pile sur ton plan. » surlignée, comme la planche « Accueil, premier jour » ; l'ancienne phrase de premier mois « Pile sur ton plan. Ajoute tes dépenses au fil du mois… » disparaît. Écart avec la décision du plan qui gardait la phrase de premier mois.
8. Lignes de « À faire » : disque de 36, séparateurs sur toute la largeur de la carte (marges de 16), comme `.rows`.
9. Sans budget (planche « sans budget ») : le mois et sa période (« 25 nov. au 24 déc. ») au centre de la barre avec `NavTitle`, l'avatar seul à droite ; la phrase « Je pars de ton modèle… » disparaît de la carte ; titre de la carte en Poppins 20.
10. Rappels (planche « rappels ») : la cloche dans un disque `accentWash` de 56, le titre en Poppins 20, et le texte réduit à « Le lundi matin, le récap de ta semaine. Le jour de paie, ton nouveau mois. »
11. Écart dit, non suivi : les planches posent le bouton « + » sur la ligne de la barre d'onglets, à sa droite ; l'app garde la barre d'onglets native et le bouton au-dessus (`FloatingAddFlow.swift`). Taille, couleur et marge du bouton sont celles de la planche.
12. Écart dit, non suivi : l'onglet Patrimoine (`isNetWorthEnabled`) n'est sur aucune planche ; la phase 7 le traite.
13. Écart dit, non suivi : les planches dessinent les marques à la main avec un filtre de tremblement (`feTurbulence`) ; le plan a décidé des tracés fixes.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | L'Accueil dans le plan ressemble à la planche « Accueil » : chiffre centré sans carte, mois au centre de la barre, œil à côté de l'avatar |
| 2    | « pile sur ton plan » est surligné en français, allemand, anglais et italien ; sur deux lignes, la bande suit le texte ; VoiceOver lit la phrase sans balise |
| 3    | La courbe touche les deux bords de l'écran, avec son aire, en clair et en sombre ; le premier jour ressemble à la planche « Accueil, premier jour » ; `ContextualCreationUITests` passe avec son assertion inversée |
| 4    | Les planches « Accueil · prévisions dépassées » et « Accueil · à combler » sont reproduites ; le bouton ouvre le mois puis « Couvrir avec mon épargne » ; une simple dépense hors prévision garde sa phrase |
| 5    | « N à pointer » n'a plus de phrase ; la note apparaît et disparaît avec les lignes d'action ; le premier jour affiche « À faire » |
| 6    | En allemand, anglais et italien, aucun des textes changés n'apparaît en français ; `ios/DESIGN.md` décrit l'Accueil livré |
| 7    | Sur les captures de l'Accueil (dans le plan, prévisions dépassées, à combler, premier jour, montants masqués, rappels, sans budget), posées à côté de leur planche en clair et en sombre où une planche sombre existe : chiffre 78, courbe de 150 partant de zéro avec ses deux dates, « aujourd'hui » à la main, œil qui change d'état, disques de 36, sans budget et rappels conformes ; VoiceOver lit la courbe avec la phrase de la planche ; chaque écart restant est nommé dans le commit |
